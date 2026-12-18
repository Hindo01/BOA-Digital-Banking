
    let currentStep = 1;
    let videoStream = null;
    let photoCaptured = false;
    let rectoUploaded = false;
    let versoUploaded = false;

    let selectedAccountType = "Marocains Résidents";
    let selectedCard = null;
    let currentContract = null;
    let signatureDrawn = false;
    let selectedAppointmentSlot = null;
    let appointmentBooked = false;

    // Définition des cartes par type de compte
    const cardsCatalog = {
        "Marocains Résidents": [
            { name: "Carte Azur", price: "50 DH / an", color: "linear-gradient(135deg, #2b5876, #4e4376)", desc: "Paiements & retraits au quotidien au Maroc. Idéale pour gérer le budget courant." },
            { name: "Carte Opale", price: "200 DH / an", color: "linear-gradient(135deg, #3a7bd5, #3a6073)", desc: "Carte internationale pour vos achats en magasin, en ligne et vos voyages." },
            { name: "Carte Gold", price: "400 DH / an", color: "linear-gradient(135deg, #f2994a, #f2c94c)", desc: "Plafonds élevés, garanties d'assurance voyage et réductions partenaires." },
            { name: "Carte Platinum", price: "1 000 DH / an", color: "linear-gradient(135deg, #232526, #414345)", desc: "Prestige, accès aux salons d'aéroport VIP et conciergerie dédiée." }
        ],
        "Pack Jeunes": [
            { name: "Carte Jeune Multiservices", price: "30 DH / an", color: "linear-gradient(135deg, #11998e, #38ef7d)", desc: "Carte complète sans contact pour étudiants et jeunes actifs. E-commerce & Maroc/International." }
        ],
        "Marocains du Monde (MRE)": [
            { name: "Bleu Card", price: "100 DH / an", color: "linear-gradient(135deg, #1e3c72, #2a5298)", desc: "Pour vos retraits et achats lors de vos séjours au Maroc, liée à votre compte MRE." },
            { name: "Visa First", price: "600 DH / an", color: "linear-gradient(135deg, #0f2027, #203a43, #2c5364)", desc: "Plafonds confortables, transfert de devises et assistance internationale renforcée." }
        ],
        "Compte Professionnel": [
            { name: "Business Pro", price: "300 DH / an", color: "linear-gradient(135deg, #141e30, #243b55)", desc: "Conçue pour les libéraux et indépendants. Gestion optimisée des dépenses d'activité." },
            { name: "Business Exclusives", price: "1 000 DH / an", color: "linear-gradient(135deg, #000000, #434343)", desc: "Plafonds de paiement très élevés, assurances professionnelles complètes et services VIP." }
        ]
    };

    let userState = {
        firstName: '',
        lastName: '',
        cniNum: '',
        email: '',
        phone: ''
    };

    function selectAccountAndGoToCardSelection(accountName) {
        selectedAccountType = accountName;
        selectedCard = null; // reset

        document.getElementById('selectedAccountDisplay').innerText = accountName;
        const container = document.getElementById('cardsSelectionContainer');
        container.innerHTML = '';

        const availableCards = cardsCatalog[accountName] || [];

        availableCards.forEach((card, index) => {
            const cardBox = document.createElement('div');
            cardBox.className = 'card-choice-box';
            cardBox.onclick = function() {
                document.querySelectorAll('.card-choice-box').forEach(b => b.classList.remove('selected'));
                cardBox.classList.add('selected');
                selectedCard = card;
                document.getElementById('btnConfirmCardChoice').disabled = false;
            };

            cardBox.innerHTML = `
                <div>
                    <div class="card-visual-mockup" style="background: ${card.color};">
                        <div class="chip"></div>
                        <div class="card-brand">BOA</div>
                        <div class="card-name-display">${card.name}</div>
                    </div>
                    <h4>${card.name}</h4>
                    <div class="price-tag">${card.price}</div>
                    <div class="desc">${card.desc}</div>
                </div>
                <button class="btn btn-outline" style="width:100%; font-size:0.85rem;">Sélectionner cette carte</button>
            `;

            container.appendChild(cardBox);
        });

        if (availableCards.length === 1) {
            container.children[0].classList.add('selected');
            selectedCard = availableCards[0];
            document.getElementById('btnConfirmCardChoice').disabled = false;
        } else {
            document.getElementById('btnConfirmCardChoice').disabled = true;
        }

        goToStep('1bis');
    }

    const accountCodes = {
        'Marocains Résidents': 'RESIDENT',
        'Pack Jeunes': 'YOUNG',
        'Marocains du Monde (MRE)': 'MRE',
        'Compte Professionnel': 'BUSINESS'
    };
    const cardCodes = {
        'Carte Azur': 'AZUR', 'Carte Opale': 'OPALE', 'Carte Gold': 'GOLD', 'Carte Platinum': 'PLATINUM',
        'Carte Jeune Multiservices': 'YOUNG_CARD', 'Bleu Card': 'MRE_BLUE', 'Visa First': 'MRE_VISA',
        'Business Pro': 'BUSINESS_PRO', 'Business Exclusives': 'BUSINESS_EXCLUSIVE'
    };

    function showApiWorkflowError(message) {
        const localBox = document.getElementById('apiWorkflowError');
        const globalBox = document.getElementById('apiGlobalMessage');
        if (currentStep === '1bis') {
            document.getElementById('apiWorkflowErrorText').textContent = message;
            localBox.style.display = 'flex';
        } else {
            document.getElementById('apiGlobalMessageText').textContent = message;
            globalBox.style.display = 'flex';
        }
    }

    async function confirmCardSelection() {
        if (!selectedCard) return;
        const button = document.getElementById('btnConfirmCardChoice');
        button.disabled = true;
        try {
            await apiRequest('/auth/me');
            const accountCode = accountCodes[selectedAccountType];
            const cardCode = cardCodes[selectedCard.name];
            if (!accountCode || !cardCode) throw new Error('Cette offre ou cette carte n’est pas encore configurée dans la démonstration.');
            const saved = await apiRequest('/applications', {
                method: 'POST',
                body: JSON.stringify({ accountCode, cardCode })
            });
            sessionStorage.setItem('boa.applicationId', saved.application.id);
            sessionStorage.setItem('boa.applicationReference', saved.application.reference);
            document.getElementById('apiWorkflowError').style.display = 'none';
            goToStep(2);
        } catch (error) {
            if (error.message.includes('Connexion')) window.location.href = 'pages/login.html';
            else showApiWorkflowError(error.message);
        } finally { button.disabled = false; }
    }

    async function savePersonalAndContinue(event) {
        event.preventDefault();
        const applicationId = sessionStorage.getItem('boa.applicationId');
        if (!applicationId) return showApiWorkflowError('Aucun dossier n’est associé à cette session. Recommencez après vous être connecté.');
        const value = (id) => document.getElementById(id).value.trim();
        try {
            await apiRequest(`/applications/${encodeURIComponent(applicationId)}/personal`, {
                method: 'PATCH',
                body: JSON.stringify({
                    firstName: value('firstName'), lastName: value('lastName'), dateOfBirth: value('dob'),
                    placeOfBirth: value('placeOfBirth'), nationality: value('nationality'), nationalId: value('cniNum'),
                    maritalStatus: value('maritalStatus'), email: value('email'), phone: value('phone'),
                    address: value('address'), city: value('city'), postalCode: value('postalCode')
                })
            });
            goToStep(3);
        } catch (error) { showApiWorkflowError(error.message); }
    }

    async function saveProfessionalAndContinue(event) {
        event.preventDefault();
        const applicationId = sessionStorage.getItem('boa.applicationId');
        if (!applicationId) return showApiWorkflowError('Aucun dossier n’est associé à cette session. Recommencez après vous être connecté.');
        const value = (id) => document.getElementById(id).value.trim();
        try {
            await apiRequest(`/applications/${encodeURIComponent(applicationId)}/professional`, {
                method: 'PATCH',
                body: JSON.stringify({
                    employmentStatus: value('proStatus'), occupation: value('jobTitle'), employer: value('company'),
                    sector: value('sector'), monthlyIncomeRange: value('salary'), incomeSource: value('incomeSource'),
                    purpose: value('accountReason'), fundsOrigin: value('fundsOrigin')
                })
            });
            goToStep(4);
        } catch (error) { showApiWorkflowError(error.message); }
    }

    function updateProgress(step) {
        const progressBar = document.getElementById('progressBar');
        if (step === 0 || step === 1 || step === '1bis') {
            progressBar.style.display = 'none';
        } else {
            progressBar.style.display = 'block';
            const stepNumber = step === '6bis' ? 7 : step === '6ter' ? 8 : step === 7 ? 9 : step === 8 ? 10 : Number(step) || 2;
            const pct = Math.round((stepNumber / 10) * 100);
            document.getElementById('progressPercent').innerText = pct + '%';
            document.getElementById('progressFill').style.width = pct + '%';
            document.getElementById('progressStepName').innerText = 'Étape ' + stepNumber + ' sur 10';
        }
    }

    function goToStep(step) {
        document.querySelectorAll('.step').forEach(el => el.classList.remove('active'));
        const globalMessage = document.getElementById('apiGlobalMessage');
        if (globalMessage) globalMessage.style.display = 'none';
        const nextStepEl = document.getElementById('step' + step);
        if (nextStepEl) {
            nextStepEl.classList.add('active');
            currentStep = step;
            updateProgress(step);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }

        if (step === 6) {
            // Réinitialiser proprement l'étape photo à chaque entrée
            resetPhotoCapture();
        }
        if (step === '6bis') loadAppointmentAvailability();
        if (step === '6ter') loadDemoContract();
    }

    async function initCamera() {
        const video = document.getElementById('webcamVideo');
        const errAlert = document.getElementById('cameraError');
        errAlert.style.display = 'none';

        try {
            videoStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
            video.srcObject = videoStream;
            document.getElementById('btnTakePhoto').disabled = false;
            document.getElementById('btnStartCamera').style.display = 'none';
        } catch (err) {
            errAlert.style.display = 'flex';
            document.getElementById('cameraErrorText').innerText = "Accès à la caméra refusé ou non supporté par votre navigateur. Veuillez importer une photo ci-dessous.";
        }
    }

    /* ============================================================
       NOUVEAU : vérification réelle de la présence d'un visage
       ============================================================
       1) On rejette d'abord toute image noire / quasi uniforme
          (cas typique : caméra virtuelle non démarrée, ex. DroidCam).
       2) Si le navigateur supporte l'API FaceDetector (Chrome/Edge),
          on l'utilise pour confirmer la présence d'un vrai visage.
       Remarque : pour un système bancaire en production, cette
       vérification doit impérativement être refaite côté serveur
       (service de détection/liveness dédié), le contrôle
       navigateur seul n'étant pas infalsifiable.
    ============================================================ */

    function getImageBrightnessStats(canvas) {
        const w = canvas.width, h = canvas.height;
        if (!w || !h) return { avg: 0, std: 0 };
        const ctx = canvas.getContext('2d');
        const data = ctx.getImageData(0, 0, w, h).data;

        let sum = 0, sumSq = 0, count = 0;
        const stride = 4 * 4; // on échantillonne 1 pixel sur 4 pour la performance
        for (let i = 0; i < data.length; i += stride) {
            const r = data[i], g = data[i + 1], b = data[i + 2];
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            sum += lum;
            sumSq += lum * lum;
            count++;
        }
        const avg = sum / count;
        const variance = Math.max((sumSq / count) - (avg * avg), 0);
        return { avg, std: Math.sqrt(variance) };
    }

    async function analyzeFaceInCanvas(canvas) {
        // 1) Image noire ou quasi uniforme (caméra non démarrée, flux vide, etc.)
        const { avg, std } = getImageBrightnessStats(canvas);
        if (avg < 18 && std < 10) {
            return {
                ok: false,
                reason: "L'image capturée est noire ou vide. Vérifiez que votre caméra (ex : DroidCam) est bien démarrée et vous transmet une image, puis reprenez la photo."
            };
        }

        // 2) Détection réelle de visage via l'API navigateur si disponible
        if ('FaceDetector' in window) {
            try {
                const detector = new FaceDetector({ maxDetectedFaces: 1, fastMode: true });
                const faces = await detector.detect(canvas);
                if (!faces || faces.length === 0) {
                    return {
                        ok: false,
                        reason: "Aucun visage n'a été détecté sur la photo. Placez votre visage bien au centre du cadre, avec un bon éclairage, puis reprenez la photo."
                    };
                }
                return { ok: true };
            } catch (e) {
                console.warn("FaceDetector indisponible ou en échec, contrôle de base uniquement :", e);
            }
        }

        // 3) Repli si l'API n'est pas supportée par le navigateur :
        // on a au moins écarté le cas de l'image noire/vide, mais on ne peut pas
        // garantir la présence d'un visage sans détection réelle.
        return {
            ok: true,
            uncertain: true,
            reason: "Votre navigateur ne permet pas une détection faciale automatique complète. La vérification finale sera confirmée par un conseiller lors de l'entretien vidéo."
        };
    }

    /* ============================================================
       NOUVEAU : comparaison biométrique réelle (selfie vs photo CNI)
       ============================================================
       Détecter "un visage" ne suffit pas : il faut vérifier que c'est
       le MÊME visage que celui imprimé sur la CNI. On utilise
       face-api.js (réseaux de neurones légers, chargés depuis un CDN)
       pour extraire un "descripteur" de chaque visage et comparer
       leur distance. Une image noire ou un visage différent sera
       rejeté ici, quoi qu'il arrive côté détection basique.
    ============================================================ */

    const FACE_API_MODEL_URL = 'https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights';
    let faceApiModelsLoaded = false;

    async function ensureFaceApiModelsLoaded() {
        if (faceApiModelsLoaded) return;
        if (typeof faceapi === 'undefined') {
            throw new Error("face-api.js n'a pas pu être chargé (vérifiez la connexion internet).");
        }
        await faceapi.nets.tinyFaceDetector.loadFromUri(FACE_API_MODEL_URL);
        await faceapi.nets.faceLandmark68Net.loadFromUri(FACE_API_MODEL_URL);
        await faceapi.nets.faceRecognitionNet.loadFromUri(FACE_API_MODEL_URL);
        faceApiModelsLoaded = true;
    }

    async function getFaceDescriptor(imageOrCanvas) {
        const detection = await faceapi
            .detectSingleFace(imageOrCanvas, new faceapi.TinyFaceDetectorOptions())
            .withFaceLandmarks()
            .withFaceDescriptor();
        return detection ? detection.descriptor : null;
    }

    async function verifyFaceMatchesCNI(selfieCanvas) {
        const fileInput = document.getElementById('fileRecto');
        if (!fileInput.files || !fileInput.files[0]) {
            return {
                ok: false,
                reason: "Aucune photo de CNI n'a été trouvée pour comparer votre visage. Revenez à l'étape précédente et rechargez votre CNI."
            };
        }

        try {
            await ensureFaceApiModelsLoaded();

            const cniImg = await loadFileAsImage(fileInput.files[0]);

            const [selfieDescriptor, cniDescriptor] = await Promise.all([
                getFaceDescriptor(selfieCanvas),
                getFaceDescriptor(cniImg)
            ]);

            if (!selfieDescriptor) {
                return {
                    ok: false,
                    reason: "Aucun visage exploitable n'a été trouvé sur votre photo. Reprenez la photo de face, bien éclairée."
                };
            }
            if (!cniDescriptor) {
                return {
                    ok: false,
                    reason: "Le visage sur la photo de votre CNI n'a pas pu être analysé. Revenez à l'étape précédente et rechargez une photo de CNI plus nette."
                };
            }

            const distance = faceapi.euclideanDistance(selfieDescriptor, cniDescriptor);
            const MATCH_THRESHOLD = 0.6; // seuil usuel pour face-api.js (plus bas = plus strict)

            if (distance > MATCH_THRESHOLD) {
                return {
                    ok: false,
                    reason: "Le visage de votre photo ne correspond pas à celui de votre CNI. Reprenez la photo de face, sans lunettes ni couvre-chef."
                };
            }

            return { ok: true };
        } catch (e) {
            console.error("Erreur de comparaison faciale :", e);
            return {
                ok: false,
                reason: "La comparaison avec la photo de votre CNI n'a pas pu être effectuée (erreur technique ou connexion internet). Veuillez réessayer."
            };
        }
    }

    async function evaluateCapturedPhoto(canvas) {
        const btnNext = document.getElementById('btnStep2Next');
        const photoSuccessEl = document.getElementById('photoSuccess');
        const noFaceErrorEl = document.getElementById('noFaceError');
        const statusEl = document.getElementById('photoAnalyzingStatus');

        photoSuccessEl.style.display = 'none';
        noFaceErrorEl.style.display = 'none';
        btnNext.disabled = true;
        photoCaptured = false;

        // 1) Contrôle de base : image noire / présence d'un visage
        statusEl.style.display = 'block';
        statusEl.innerText = "Analyse de la photo en cours...";
        const basicResult = await analyzeFaceInCanvas(canvas);

        if (!basicResult.ok) {
            statusEl.style.display = 'none';
            document.getElementById('noFaceErrorText').innerText = basicResult.reason;
            noFaceErrorEl.style.display = 'flex';
            document.getElementById('btnRetakePhoto').style.display = 'inline-flex';
            return;
        }

        // 2) Comparaison biométrique avec la photo imprimée sur la CNI
        statusEl.innerText = "Comparaison avec la photo de votre CNI en cours...";
        const matchResult = await verifyFaceMatchesCNI(canvas);
        statusEl.style.display = 'none';

        if (!matchResult.ok) {
            document.getElementById('noFaceErrorText').innerText = matchResult.reason;
            noFaceErrorEl.style.display = 'flex';
            document.getElementById('btnRetakePhoto').style.display = 'inline-flex';
            return;
        }

        photoCaptured = true;
        photoSuccessEl.style.display = 'flex';
        btnNext.disabled = false;
        document.getElementById('btnRetakePhoto').style.display = 'inline-flex';
    }

    function resetPhotoCapture() {
        const video = document.getElementById('webcamVideo');
        const canvas = document.getElementById('photoCanvas');

        photoCaptured = false;
        document.getElementById('photoSuccess').style.display = 'none';
        document.getElementById('noFaceError').style.display = 'none';
        document.getElementById('cameraError').style.display = 'none';
        document.getElementById('photoAnalyzingStatus').style.display = 'none';
        document.getElementById('btnStep2Next').disabled = true;
        document.getElementById('btnRetakePhoto').style.display = 'none';

        canvas.style.display = 'none';
        video.style.display = 'block';

        const filePhoto = document.getElementById('filePhoto');
        if (filePhoto) filePhoto.value = '';

        if (videoStream) {
            document.getElementById('btnTakePhoto').disabled = false;
        } else {
            document.getElementById('btnStartCamera').style.display = 'inline-flex';
            document.getElementById('btnTakePhoto').disabled = true;
        }
    }

    async function takePhoto() {
        const video = document.getElementById('webcamVideo');
        const canvas = document.getElementById('photoCanvas');
        const ctx = canvas.getContext('2d');
        const btnTake = document.getElementById('btnTakePhoto');

        canvas.width = video.videoWidth || 300;
        canvas.height = video.videoHeight || 300;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        video.style.display = 'none';
        canvas.style.display = 'block';

        if (videoStream) {
            videoStream.getTracks().forEach(track => track.stop());
        }

        btnTake.disabled = true;
        btnTake.classList.add('btn-analyzing');
        const originalText = btnTake.innerHTML;
        btnTake.innerHTML = 'Analyse en cours...';

        await evaluateCapturedPhoto(canvas);

        btnTake.classList.remove('btn-analyzing');
        btnTake.innerHTML = originalText;
    }

    function handleFilePhoto(input) {
        if (input.files && input.files[0]) {
            const reader = new FileReader();
            reader.onload = function(e) {
                const canvas = document.getElementById('photoCanvas');
                const ctx = canvas.getContext('2d');
                const img = new Image();
                img.onload = async function() {
                    canvas.width = img.width;
                    canvas.height = img.height;
                    ctx.drawImage(img, 0, 0);
                    document.getElementById('webcamVideo').style.display = 'none';
                    canvas.style.display = 'block';

                    await evaluateCapturedPhoto(canvas);
                };
                img.src = e.target.result;
            };
            reader.readAsDataURL(input.files[0]);
        }
    }

    function validatePhotoStep() {
        if (photoCaptured) {
            goToStep('6bis');
        }
    }

    async function handleCNIUpload(input, side) {
        if (input.files && input.files[0]) {
            const file = input.files[0];
            if (side === 'recto') rectoUploaded = false;
            else versoUploaded = false;
            document.getElementById('btnStep5Next').disabled = true;
            const reader = new FileReader();
            reader.onload = async function(e) {
                if (side === 'recto') {
                    const preview = document.getElementById('previewRecto');
                    preview.src = e.target.result;
                    preview.style.display = 'block';
                    document.getElementById('statusRecto').innerText = file.name;
                } else {
                    const preview = document.getElementById('previewVerso');
                    preview.src = e.target.result;
                    preview.style.display = 'block';
                    document.getElementById('statusVerso').innerText = file.name;
                }

                const applicationId = sessionStorage.getItem('boa.applicationId');
                if (!applicationId) return showApiWorkflowError('Connectez-vous et créez votre demande avant de joindre les documents.');
                const form = new FormData();
                form.append('type', side === 'recto' ? 'ID_FRONT' : 'ID_BACK');
                form.append('document', file, file.name);
                try {
                    const saved = await apiRequest(`/applications/${encodeURIComponent(applicationId)}/documents`, { method: 'POST', body: form });
                    const labelId = side === 'recto' ? 'statusRecto' : 'statusVerso';
                    document.getElementById(labelId).innerText = `${saved.document.originalName} · document chiffré et enregistré`;
                    if (side === 'recto') rectoUploaded = true;
                    else versoUploaded = true;
                } catch (error) {
                    if (side === 'recto') rectoUploaded = false;
                    else versoUploaded = false;
                    showApiWorkflowError(error.message);
                }

                if (rectoUploaded && versoUploaded) {
                    document.getElementById('btnStep5Next').disabled = false;
                }
            };
            reader.readAsDataURL(file);
        }
    }

    /* ============================================================
       NOUVEAU : comparaison OCR robuste
       ============================================================
       Le texte lu par Tesseract contient souvent : accents mal lus,
       espaces/retours à la ligne parasites, et 1-2 caractères
       confondus (O/0, I/1, S/5...). Une comparaison "includes()"
       stricte rejette donc des CNI pourtant correctes.
       On normalise (majuscules, sans accents, sans espaces/ponctuation)
       puis on tolère une petite distance d'édition (Levenshtein).
    ============================================================ */

    function normalizeForMatch(str) {
        return (str || '')
            .toUpperCase()
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // enlève les accents
            .replace(/[^A-Z0-9]/g, ''); // garde uniquement lettres/chiffres
    }

    function levenshteinDistance(a, b) {
        const m = a.length, n = b.length;
        if (m === 0) return n;
        if (n === 0) return m;
        const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
        for (let i = 0; i <= m; i++) dp[i][0] = i;
        for (let j = 0; j <= n; j++) dp[0][j] = j;
        for (let i = 1; i <= m; i++) {
            for (let j = 1; j <= n; j++) {
                if (a[i - 1] === b[j - 1]) {
                    dp[i][j] = dp[i - 1][j - 1];
                } else {
                    dp[i][j] = 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
                }
            }
        }
        return dp[m][n];
    }

    // Cherche "needle" dans "haystack" en tolérant de petites erreurs OCR
    function fuzzyContains(haystack, needle, maxDistanceRatio) {
        if (!needle) return true;
        if (haystack.includes(needle)) return true;

        const nLen = needle.length;
        const maxDist = Math.max(1, Math.round(nLen * maxDistanceRatio));

        for (let start = 0; start <= haystack.length - 1; start++) {
            for (let lenDelta = -2; lenDelta <= 2; lenDelta++) {
                const winLen = nLen + lenDelta;
                if (winLen <= 0) continue;
                const window = haystack.substr(start, winLen);
                if (window.length === 0) continue;
                if (levenshteinDistance(window, needle) <= maxDist) return true;
            }
        }
        return false;
    }

    /* ============================================================
       NOUVEAU : pré-traitement d'image pour améliorer l'OCR
       ============================================================
       Une photo de CNI prise au téléphone est souvent : trop petite,
       peu contrastée, avec un léger flou. Tesseract lit beaucoup
       mieux une image agrandie, en niveaux de gris, avec un
       contraste étiré. On applique ce traitement avant l'OCR.
    ============================================================ */

    function loadFileAsImage(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = reject;
                img.src = e.target.result;
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    function preprocessImageForOCR(img) {
        // 1) Agrandissement : Tesseract est bien plus fiable sur une image
        //    dont les caractères font au moins ~25-30px de haut.
        const targetLongSide = 1800;
        const longSide = Math.max(img.width, img.height);
        const scale = Math.min(3, Math.max(1, targetLongSide / longSide));

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        // 2) Niveaux de gris + étirement du contraste (contrast stretching)
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;
        const gray = new Float32Array(data.length / 4);

        let min = 255, max = 0;
        for (let i = 0, p = 0; i < data.length; i += 4, p++) {
            const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            gray[p] = lum;
            if (lum < min) min = lum;
            if (lum > max) max = lum;
        }
        const range = Math.max(max - min, 1);

        for (let i = 0, p = 0; i < data.length; i += 4, p++) {
            let v = ((gray[p] - min) / range) * 255;
            v = Math.min(255, Math.max(0, (v - 128) * 1.35 + 128)); // léger boost de contraste
            data[i] = data[i + 1] = data[i + 2] = v;
        }
        ctx.putImageData(imageData, 0, 0);

        return canvas;
    }

    // Convertit une date ISO (input type="date", ex: "2007-05-15") en "DDMMAAAA"
    // pour la comparer au texte OCR quel que soit le séparateur utilisé sur la CNI
    // (15.05.2007, 15/05/2007, etc. deviennent tous "15052007" une fois normalisés).
    function formatDobDigits(isoDate) {
        if (!isoDate) return '';
        const parts = isoDate.split('-');
        if (parts.length !== 3) return '';
        const [yyyy, mm, dd] = parts;
        if (!yyyy || !mm || !dd) return '';
        return `${dd}${mm}${yyyy}`;
    }

    async function processCNIandVerify() {
        const btn = document.getElementById('btnStep5Next');
        btn.disabled = true;
        btn.innerText = "Analyse OCR en cours...";

        userState.firstName = document.getElementById('firstName').value.trim();
        userState.lastName = document.getElementById('lastName').value.trim();
        userState.dob = document.getElementById('dob').value.trim();
        userState.cniNum = document.getElementById('cniNum').value.trim();
        userState.email = document.getElementById('email').value.trim();
        userState.phone = document.getElementById('phone').value.trim();

        try {
            const fileInput = document.getElementById('fileRecto');
            if (fileInput.files && fileInput.files[0]) {

                // Pré-traitement : agrandissement + contraste avant l'OCR
                const img = await loadFileAsImage(fileInput.files[0]);
                const processedCanvas = preprocessImageForOCR(img);

                const worker = await Tesseract.createWorker('fra');
                // PSM 11 = "texte épars" : mieux adapté à une carte d'identité
                // dont les champs sont dispersés plutôt qu'un paragraphe continu.
                await worker.setParameters({ tessedit_pageseg_mode: '11' });

                const ret = await worker.recognize(processedCanvas);
                const extractedTextRaw = ret.data.text;
                await worker.terminate();

                const extractedNorm = normalizeForMatch(extractedTextRaw);
                const enteredFirstNameNorm = normalizeForMatch(userState.firstName);
                const enteredLastNameNorm = normalizeForMatch(userState.lastName);
                const enteredCniNorm = normalizeForMatch(userState.cniNum);
                const enteredDobDigits = formatDobDigits(userState.dob);

                btn.disabled = false;
                btn.innerText = "Continuer";

                // Garde-fou : si l'OCR n'a quasiment rien lu, ce n'est pas une
                // "incohérence" mais une image illisible -> on redemande une photo
                // plutôt que d'afficher un faux blocage KYC.
                if (extractedNorm.length < 25) {
                    document.getElementById('statusRecto').innerText = "Photo illisible, veuillez réessayer avec plus de lumière et une image nette.";
                    document.getElementById('previewRecto').style.display = 'none';
                    rectoUploaded = false;
                    document.getElementById('btnStep5Next').disabled = true;
                    alert("La photo du recto de la CNI est trop peu lisible pour être analysée. Merci de reprendre une photo nette, bien éclairée, sans reflet, avec la carte qui remplit le cadre.");
                    goToStep(4);
                    return;
                }

                let mismatch = false;
                let reasons = [];

                // Tolérance ~25% de la longueur pour le nom (accents, tirets, espaces)
                if (enteredLastNameNorm.length > 2 && !fuzzyContains(extractedNorm, enteredLastNameNorm, 0.25)) {
                    mismatch = true;
                    reasons.push(`Le nom "${userState.lastName}" n'a pas été détecté sur la CNI.`);
                }

                // Tolérance ~25% pour le prénom, même logique que pour le nom
                if (enteredFirstNameNorm.length > 2 && !fuzzyContains(extractedNorm, enteredFirstNameNorm, 0.25)) {
                    mismatch = true;
                    reasons.push(`Le prénom "${userState.firstName}" n'a pas été détecté sur la CNI.`);
                }

                // Tolérance stricte (~12%, soit ~1 chiffre) pour la date de naissance :
                // chaque chiffre compte, mais on tolère une petite erreur OCR (0/O, 1/I...)
                if (enteredDobDigits.length === 8 && !fuzzyContains(extractedNorm, enteredDobDigits, 0.12)) {
                    mismatch = true;
                    reasons.push(`La date de naissance saisie (${userState.dob}) ne correspond pas à la CNI.`);
                }

                // Tolérance un peu plus large (~20%) pour le numéro CNI, l'OCR
                // confondant facilement O/0, I/1, S/5 sur ce type de police.
                if (enteredCniNorm.length > 3 && !fuzzyContains(extractedNorm, enteredCniNorm, 0.2)) {
                    mismatch = true;
                    reasons.push(`Le numéro CNI "${userState.cniNum}" ne correspond pas au document.`);
                }

                if (mismatch) {
                    document.getElementById('kycGlobalErrorText').innerText = reasons.join(" ");
                    document.getElementById('ocrDebugText').innerText = extractedTextRaw.trim() || "(aucun texte détecté sur l'image)";
                    goToStep(5);
                } else {
                    goToStep(6);
                }
            } else {
                btn.disabled = false;
                btn.innerText = "Continuer";
                goToStep(6);
            }
        } catch (err) {
            console.error(err);
            btn.disabled = false;
            btn.innerText = "Continuer";
            alert("Une erreur est survenue pendant l'analyse de la CNI. Veuillez réessayer.");
        }
    }

    async function processDeposit() {
        const amount = document.getElementById('depositAmount').value;
        if (!amount || amount < 100) {
            showApiWorkflowError("Le montant minimum de démonstration est de 100 DH.");
            return;
        }
        const applicationId = sessionStorage.getItem('boa.applicationId');
        if (!applicationId) return showApiWorkflowError('Dossier non trouvé. Reconnectez-vous et reprenez votre demande.');
        const method = document.querySelector('input[name="payMethod"]:checked')?.value === 'virement' ? 'TRANSFER' : 'AGENCY';
        try {
            const result = await apiRequest(`/applications/${encodeURIComponent(applicationId)}/deposit-simulation`, {
                method: 'POST', body: JSON.stringify({ amountMad: Number(amount), method })
            });
            document.getElementById('finalDossierNum').innerText = result.applicationReference;
            document.getElementById('finalAccountChoice').innerText = selectedAccountType;
            document.getElementById('finalCardChoice').innerText = selectedCard ? `${selectedCard.name} (${selectedCard.price})` : '—';
            goToStep(8);
        } catch (error) { showApiWorkflowError(error.message); }
    }

    async function loadDemoContract() {
        const applicationId = sessionStorage.getItem('boa.applicationId');
        if (!applicationId) return showApiWorkflowError('Reconnectez-vous et reprenez votre demande pour générer le contrat.');
        try {
            currentContract = await apiRequest(`/applications/${encodeURIComponent(applicationId)}/contract`, { method: 'POST', body: '{}' });
            document.getElementById('contractText').textContent = currentContract.contract.content;
            document.getElementById('contractHash').textContent = `Empreinte SHA-256 du document : ${currentContract.contract.contentHash}`;
        } catch (error) { showApiWorkflowError(error.message); }
    }

    async function loadAppointmentAvailability() {
        const summary = document.getElementById('appointmentSummary');
        const button = document.getElementById('bookAppointmentButton');
        const stored = sessionStorage.getItem('boa.appointmentLabel');
        if (stored) {
            appointmentBooked = true;
            summary.textContent = `Créneau demandé : ${stored}. Aucune visioconférence n’est connectée.`;
            summary.style.display = 'block';
            button.disabled = false;
            button.textContent = 'Continuer vers le contrat';
            return;
        }
        summary.style.display = 'none';
        button.disabled = true;
        button.textContent = 'Confirmer le créneau';
        selectedAppointmentSlot = null;
        try {
            const result = await apiRequest('/appointments/availability');
            const container = document.getElementById('appointmentSlots');
            container.replaceChildren();
            if (!result.slots.length) { container.textContent = 'Aucun créneau disponible pour le moment.'; return; }
            result.slots.forEach((slot) => {
                const option = document.createElement('button');
                option.type = 'button';
                option.className = 'time-slot';
                option.textContent = slot.label;
                option.addEventListener('click', () => {
                    container.querySelectorAll('.time-slot').forEach((item) => item.classList.remove('selected'));
                    option.classList.add('selected');
                    selectedAppointmentSlot = slot;
                    button.disabled = false;
                });
                container.appendChild(option);
            });
        } catch (error) { showApiWorkflowError(error.message); }
    }

    async function bookDemoAppointment() {
        if (appointmentBooked) { goToStep('6ter'); return; }
        const applicationId = sessionStorage.getItem('boa.applicationId');
        if (!applicationId || !selectedAppointmentSlot) return showApiWorkflowError('Sélectionnez un créneau proposé.');
        try {
            const result = await apiRequest(`/applications/${encodeURIComponent(applicationId)}/appointments`, {
                method: 'POST', body: JSON.stringify({ startsAt: selectedAppointmentSlot.startsAt })
            });
            appointmentBooked = true;
            const label = new Date(result.appointment.startsAt).toLocaleString('fr-FR');
            sessionStorage.setItem('boa.appointmentLabel', label);
            const summary = document.getElementById('appointmentSummary');
            summary.textContent = `Créneau demandé : ${label}. Le rendez-vous est enregistré dans la démonstration; aucune visioconférence n’est connectée.`;
            summary.style.display = 'block';
            document.getElementById('appointmentSlots').querySelectorAll('button').forEach((item) => { item.disabled = true; });
            const button = document.getElementById('bookAppointmentButton');
            button.textContent = 'Continuer vers le contrat';
            button.disabled = false;
        } catch (error) { showApiWorkflowError(error.message); }
    }

    function downloadContractText() {
        if (!currentContract) return showApiWorkflowError('Le contrat est encore en cours de préparation.');
        const blob = new Blob([currentContract.contract.content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `contrat-demo-${currentContract.contract.version}.txt`;
        link.click();
        URL.revokeObjectURL(url);
    }

    const signatureCanvas = document.getElementById('signatureCanvas');
    const signatureContext = signatureCanvas.getContext('2d');
    let isDrawingSignature = false;
    signatureContext.lineWidth = 4;
    signatureContext.lineCap = 'round';
    signatureContext.lineJoin = 'round';
    signatureContext.strokeStyle = '#002D5B';
    function signaturePoint(event) {
        const rect = signatureCanvas.getBoundingClientRect();
        return { x: (event.clientX - rect.left) * signatureCanvas.width / rect.width, y: (event.clientY - rect.top) * signatureCanvas.height / rect.height };
    }
    signatureCanvas.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        signatureCanvas.setPointerCapture(event.pointerId);
        const point = signaturePoint(event);
        signatureContext.beginPath();
        signatureContext.moveTo(point.x, point.y);
        isDrawingSignature = true;
    });
    signatureCanvas.addEventListener('pointermove', (event) => {
        if (!isDrawingSignature) return;
        const point = signaturePoint(event);
        signatureContext.lineTo(point.x, point.y);
        signatureContext.stroke();
        signatureDrawn = true;
    });
    signatureCanvas.addEventListener('pointerup', () => { isDrawingSignature = false; });
    signatureCanvas.addEventListener('pointercancel', () => { isDrawingSignature = false; });

    function clearDemoSignature() {
        signatureContext.clearRect(0, 0, signatureCanvas.width, signatureCanvas.height);
        signatureDrawn = false;
    }

    async function submitDemoSignature() {
        if (!currentContract) return showApiWorkflowError('Chargez d’abord le contrat de démonstration.');
        if (!document.getElementById('contractConsent').checked) return showApiWorkflowError('Cochez le consentement avant de signer.');
        if (!signatureDrawn) return showApiWorkflowError('Dessinez votre signature dans la zone prévue.');
        const applicationId = sessionStorage.getItem('boa.applicationId');
        try {
            const result = await apiRequest(`/applications/${encodeURIComponent(applicationId)}/signature`, {
                method: 'POST',
                body: JSON.stringify({ contractId: currentContract.contract.id, consent: true, signatureData: signatureCanvas.toDataURL('image/png') })
            });
            document.getElementById('apiGlobalMessage').style.display = 'none';
            goToStep(7);
        } catch (error) { showApiWorkflowError(error.message); }
    }

    async function prefillVerifiedProfile() {
        try {
            let profile;
            for (let attempt = 0; attempt < 5; attempt++) {
                try {
                    profile = await apiRequest('/auth/me');
                    break;
                } catch (error) {
                    if (error.status === 401 || attempt === 4) throw error;
                    await new Promise((resolve) => setTimeout(resolve, 400 + attempt * 350));
                }
            }
            const { user } = profile;
            const values = { firstName: user.firstName, lastName: user.lastName, email: user.email, phone: user.phone };
            for (const [id, value] of Object.entries(values)) {
                const input = document.getElementById(id);
                if (input && !input.value && value) input.value = value;
            }
        } catch (error) {
            if (error.status === 401) window.location.replace('pages/login.html');
            else {
                document.documentElement.style.visibility = 'visible';
                showApiWorkflowError('L’API redémarre ou est temporairement indisponible. Votre session reste conservée ; actualisez la page dans quelques secondes.');
            }
        }
    }
    prefillVerifiedProfile();

    if (new URLSearchParams(window.location.search).get('start') === '1') goToStep(1);
