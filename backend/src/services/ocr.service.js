const { decryptField } = require('../utils/encryption');

function normalizeText(value) {
  return String(value || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]/g, '');
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

function fuzzyContains(haystack, needle, maxRatio = 0.25) {
  if (!needle) return { matched: true, distance: 0 };
  if (!haystack) return { matched: false, distance: needle.length };
  if (haystack.includes(needle)) return { matched: true, distance: 0 };

  const nLen = needle.length;
  const maxDist = Math.max(1, Math.round(nLen * maxRatio));
  let best = nLen;

  for (let start = 0; start < haystack.length; start += 1) {
    for (let delta = -2; delta <= 2; delta += 1) {
      const len = nLen + delta;
      if (len <= 0 || start + len > haystack.length) continue;
      const slice = haystack.slice(start, start + len);
      const dist = levenshtein(slice, needle);
      if (dist < best) best = dist;
      if (dist <= maxDist) return { matched: true, distance: dist };
    }
  }
  return { matched: false, distance: best };
}

function formatDobDigits(dateValue) {
  if (!dateValue) return '';
  const iso = dateValue instanceof Date ? dateValue.toISOString().slice(0, 10) : String(dateValue).slice(0, 10);
  const [yyyy, mm, dd] = iso.split('-');
  if (!yyyy || !mm || !dd) return '';
  return `${dd}${mm}${yyyy}`;
}

async function runServerTesseract(buffer) {
  const { createWorker } = require('tesseract.js');
  let workerError = null;
  const worker = await createWorker('fra', 1, {
    errorHandler: (err) => {
      workerError = err instanceof Error ? err : new Error(String(err || 'Tesseract worker error'));
    },
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: '11' });
    const ret = await worker.recognize(buffer);
    if (workerError) throw workerError;
    return {
      text: ret?.data?.text || '',
      confidence: typeof ret?.data?.confidence === 'number' ? ret.data.confidence : null,
      engine: 'tesseract-server',
    };
  } finally {
    await worker.terminate().catch(() => {});
  }
}

function compareOcrWithApplicant({ rawText, confidence = null, user, personalInformation }) {
  const normalizedText = normalizeText(rawText);
  const readable = normalizedText.length >= 20;
  const mismatches = [];
  const checks = {};

  const lastNameNorm = normalizeText(user?.lastName);
  const firstNameNorm = normalizeText(user?.firstName);
  const dobDigits = formatDobDigits(personalInformation?.dateOfBirth);

  let nationalIdPlain = '';
  if (personalInformation?.nationalIdEncrypted) {
    try {
      nationalIdPlain = decryptField(personalInformation.nationalIdEncrypted) || '';
    } catch {
      nationalIdPlain = '';
    }
  }
  const nationalIdNorm = normalizeText(nationalIdPlain);

  if (!readable) {
    mismatches.push({
      field: 'document',
      label: 'Lisibilité du document',
      reason: 'Le texte extrait par OCR est insuffisant pour effectuer une comparaison automatique fiable.',
    });
  } else {
    if (lastNameNorm.length > 2) {
      const res = fuzzyContains(normalizedText, lastNameNorm, 0.25);
      checks.lastName = res.matched;
      if (!res.matched) {
        mismatches.push({
          field: 'lastName',
          label: 'Nom de famille',
          expected: user.lastName,
          reason: `Le nom "${user.lastName}" n’a pas été reconnu avec certitude sur le document.`,
        });
      }
    }
    if (firstNameNorm.length > 2) {
      const res = fuzzyContains(normalizedText, firstNameNorm, 0.25);
      checks.firstName = res.matched;
      if (!res.matched) {
        mismatches.push({
          field: 'firstName',
          label: 'Prénom',
          expected: user.firstName,
          reason: `Le prénom "${user.firstName}" n’a pas été reconnu avec certitude sur le document.`,
        });
      }
    }
    if (dobDigits.length === 8) {
      const res = fuzzyContains(normalizedText, dobDigits, 0.12);
      checks.dateOfBirth = res.matched;
      if (!res.matched) {
        mismatches.push({
          field: 'dateOfBirth',
          label: 'Date de naissance',
          expected: dobDigits.replace(/^(\d{2})(\d{2})(\d{4})$/, '$1/$2/$3'),
          reason: 'La date de naissance saisie ne correspond pas aux chiffres détectés sur la pièce.',
        });
      }
    }
    if (nationalIdNorm.length > 3) {
      const res = fuzzyContains(normalizedText, nationalIdNorm, 0.2);
      checks.nationalId = res.matched;
      if (!res.matched) {
        mismatches.push({
          field: 'nationalId',
          label: 'Numéro de pièce d’identité',
          reason: 'Le numéro de pièce saisi ne correspond pas au document analysé.',
        });
      }
    }
  }

  const lowConfidence = typeof confidence === 'number' && confidence < 60;
  const needsHumanReview = !readable || mismatches.length > 0 || lowConfidence;

  return {
    readable,
    checks,
    mismatches,
    confidence,
    needsHumanReview,
    isConclusiveProof: false,
    extractedData: {
      normalizedLength: normalizedText.length,
      checks,
      previewSnippet: String(rawText || '').trim().slice(0, 600),
      disclaimer: 'L’OCR est une aide à la saisie et au pré-contrôle. Il ne constitue jamais une preuve suffisante d’identité sans revue humaine.',
    },
  };
}

module.exports = {
  normalizeText,
  fuzzyContains,
  formatDobDigits,
  runServerTesseract,
  compareOcrWithApplicant,
};
