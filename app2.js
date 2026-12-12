const STORAGE_KEY = "bintou_sim_simakan_pro_v2";
const AUTH_KEY = "bintou_sim_simakan_passcode_v1";
const PAYS_LISTE = ["Dubaï", "Turquie", "Égypte", "Inde"];

const firebaseConfig = {
  apiKey: "AIzaSyC5-QJPlCUDLb9AePjvhioQter15Vzyqg8",
  authDomain: "bintou-sim-simakan.firebaseapp.com",
  projectId: "bintou-sim-simakan",
  storageBucket: "bintou-sim-simakan.firebasestorage.app",
  messagingSenderId: "952439590964",
  appId: "1:952439590964:web:c6183e580ac04243e13a61",
  measurementId: "G-2VXFX7FK11"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const BOUTIQUE_DOC = db.collection("boutique").doc("bintou_sim_simakan_state");
const COMMANDES_COL = db.collection("commandes");

let state = loadLocalState();
let dernierRecuTexte = "";
let modeCreationCode = false;

function isModeClientUrl() {
  return new URLSearchParams(window.location.search).get("client") === "1";
}

function loadLocalState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      return {
        stock: parsed.stock || [],
        ventes: parsed.ventes || [],
        depenses: parsed.depenses || [],
        commandes: parsed.commandes || [],
        marchand: parsed.marchand || {
          codeOM: "À configurer",
          codeMoMo: "À configurer",
          whatsapp: "224620000000"
        }
      };
    } catch {
      // Ignore parse error and return default state
    }
  }
  return {
    stock: [],
    ventes: [],
    depenses: [],
    commandes: [],
    marchand: {
      codeOM: "À configurer",
      codeMoMo: "À configurer",
      whatsapp: "224620000000"
    }
  };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    stock: state.stock,
    ventes: state.ventes,
    depenses: state.depenses,
    marchand: state.marchand
  }));

  BOUTIQUE_DOC.set({
    stock: state.stock,
    ventes: state.ventes,
    depenses: state.depenses,
    marchand: state.marchand
  }, { merge: true }).catch((err) => console.error("Erreur sync boutique Firestore:", err));

  refreshAll();
}

function ecouterFirestoreEnTempsReel() {
  BOUTIQUE_DOC.onSnapshot((docSnap) => {
    if (docSnap.exists) {
      const data = docSnap.data();
      state.stock = data.stock || [];
      state.ventes = data.ventes || [];
      state.depenses = data.depenses || [];
      state.marchand = data.marchand || state.marchand;
      refreshAll();
    } else if (!isModeClientUrl()) {
      BOUTIQUE_DOC.set({
        stock: state.stock,
        ventes: state.ventes,
        depenses: state.depenses,
        marchand: state.marchand
      }).catch((err) => console.error("Erreur init doc boutique:", err));
    }
  }, (err) => {
    console.error("Erreur écoute boutique:", err);
  });

  if (!isModeClientUrl()) {
    COMMANDES_COL.orderBy("createdAt", "desc").onSnapshot((snapshot) => {
      state.commandes = snapshot.docs.map((d) => ({
        id: d.id,
        ...d.data()
      }));
      renderCommandes();
    }, (err) => {
      console.error("Erreur écoute commandes:", err);
    });
  }
}

function formatGNF(n) {
  return new Intl.NumberFormat("fr-FR").format(Math.round(n || 0)) + " GNF";
}

// ==========================================
// 1. SÉCURITÉ / CODE D'ACCÈS
// ==========================================
function initLockScreen() {
  if (isModeClientUrl()) {
    const screen = document.getElementById("lock-screen");
    if (screen) screen.style.display = "none";
    return;
  }

  const savedCode = localStorage.getItem(AUTH_KEY);
  const screen = document.getElementById("lock-screen");
  const msg = document.getElementById("lock-message");
  const btnSubmit = document.getElementById("lock-submit-btn");
  const btnChange = document.getElementById("btn-changer-code");
  const errorEl = document.getElementById("lock-error");

  if (!screen || !msg || !btnSubmit || !btnChange || !errorEl) return;

  errorEl.classList.add("hidden");
  errorEl.textContent = "";

  if (!savedCode) {
    modeCreationCode = true;
    msg.textContent = "Première ouverture : choisis un code d'accès (au moins 4 caractères).";
    btnSubmit.textContent = "Enregistrer le code";
    btnChange.classList.add("hidden");
  } else {
    modeCreationCode = false;
    msg.textContent = "Entre ton code d'accès pour ouvrir la gestion de la boutique.";
    btnSubmit.textContent = "Déverrouiller";
    btnChange.classList.remove("hidden");
  }

  screen.classList.remove("hidden");
  setTimeout(() => document.getElementById("lock-code-input")?.focus(), 50);
}

document.getElementById("lock-form")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const input = document.getElementById("lock-code-input");
  const errorEl = document.getElementById("lock-error");
  const screen = document.getElementById("lock-screen");
  const codeSaisi = (input?.value || "").trim();

  if (modeCreationCode) {
    if (codeSaisi.length < 4) {
      errorEl.textContent = "Choisis un code d'au moins 4 caractères.";
      errorEl.classList.remove("hidden");
      return;
    }
    localStorage.setItem(AUTH_KEY, codeSaisi);
    input.value = "";
    screen.classList.add("hidden");
    alert("Code d'accès enregistré !");
    return;
  }

  const savedCode = localStorage.getItem(AUTH_KEY);
  if (codeSaisi === savedCode) {
    input.value = "";
    errorEl.classList.add("hidden");
    screen.classList.add("hidden");
  } else {
    errorEl.textContent = "Code incorrect. Réessaie.";
    errorEl.classList.remove("hidden");
    input.select();
  }
});

document.getElementById("btn-changer-code")?.addEventListener("click", () => {
  const savedCode = localStorage.getItem(AUTH_KEY);
  const errorEl = document.getElementById("lock-error");
  const actuel = prompt("Entre ton code actuel pour le modifier :");
  if (actuel === null) return;

  if (actuel.trim() !== savedCode) {
    errorEl.textContent = "Code actuel incorrect.";
    errorEl.classList.remove("hidden");
    return;
  }

  const nouveau = prompt("Entre le nouveau code (au moins 4 caractères) :");
  if (nouveau === null) return;
  const propre = nouveau.trim();

  if (propre.length < 4) {
    errorEl.textContent = "Le nouveau code doit contenir au moins 4 caractères.";
    errorEl.classList.remove("hidden");
    return;
  }

  localStorage.setItem(AUTH_KEY, propre);
  errorEl.classList.add("hidden");
  alert("Code mis à jour avec succès !");
});

// ==========================================
// 2. NAVIGATION ENTRE ONGLETS
// ==========================================
document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));

    btn.classList.add("active");
    document.getElementById("tab-" + btn.dataset.tab).classList.add("active");
    refreshAll();
  });
});

// ==========================================
// 3. CALCULATEUR COÛT DE REVIENT & VOYAGES
// ==========================================
function getImportCalcul() {
  const prixDevise = parseFloat(document.getElementById("imp-prix-devise").value) || 0;
  const taux = parseFloat(document.getElementById("imp-taux").value) || 0;
  const frais = parseFloat(document.getElementById("imp-frais").value) || 0;
  const vente = parseFloat(document.getElementById("imp-vente").value) || 0;

  const coutRevient = (prixDevise * taux) + frais;
  const marge = vente - coutRevient;
  return { coutRevient, marge };
}

["imp-prix-devise", "imp-taux", "imp-frais", "imp-vente"].forEach((id) => {
  document.getElementById(id)?.addEventListener("input", () => {
    const { coutRevient, marge } = getImportCalcul();
    document.getElementById("import-apercu").innerHTML =
      `Coût de revient unitaire estimé : <strong>${formatGNF(coutRevient)}</strong> • Marge unitaire : <strong>${formatGNF(marge)}</strong>`;
  });
});

document.getElementById("import-form")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const { coutRevient } = getImportCalcul();

  state.stock.push({
    id: Date.now().toString(),
    voyage: document.getElementById("imp-voyage").value.trim(),
    pays: document.getElementById("imp-pays").value,
    nom: document.getElementById("imp-nom").value.trim(),
    taille: document.getElementById("imp-taille").value,
    qteInitiale: parseInt(document.getElementById("imp-qte").value, 10),
    qte: parseInt(document.getElementById("imp-qte").value, 10),
    coutRevient,
    prixVente: parseFloat(document.getElementById("imp-vente").value) || 0
  });

  saveState();
  e.target.reset();
  document.getElementById("imp-qte").value = 10;
  document.getElementById("imp-frais").value = 25000;
  document.getElementById("import-apercu").innerHTML =
    `Coût de revient unitaire estimé : <strong>0 GNF</strong> • Marge unitaire : <strong>0 GNF</strong>`;
  alert("Lot enregistré dans le voyage et ajouté au stock !");
});

// ==========================================
// 4. STOCK D'ABAYAS
// ==========================================
document.getElementById("filtre-pays")?.addEventListener("change", renderStock);

function renderStock() {
  const filtre = document.getElementById("filtre-pays")?.value || "TOUS";
  const container = document.getElementById("stock-liste");
  if (!container) return;
  container.innerHTML = "";

  const liste = state.stock.filter((item) => filtre === "TOUS" || item.pays === filtre);
  if (!liste.length) {
    container.innerHTML = `<p class="hint">Aucune abaya en stock pour ce filtre.</p>`;
    return;
  }

  liste.forEach((item) => {
    const div = document.createElement("div");
    div.className = "item-card";
    div.innerHTML = `
      <span class="badge">${item.pays} • Taille ${item.taille}</span>
      <h3>${item.nom}</h3>
      <p class="hint" style="margin:0;">Voyage : ${item.voyage}</p>
      <p><strong>En stock :</strong> ${item.qte} / ${item.qteInitiale} pièce(s)</p>
      <p><strong>Coût revient :</strong> ${formatGNF(item.coutRevient)}</p>
      <p><strong>Prix vente :</strong> ${formatGNF(item.prixVente)}</p>
      <button type="button" class="btn-danger" onclick="supprimerStock('${item.id}')">Supprimer</button>
    `;
    container.appendChild(div);
  });
}

function supprimerStock(id) {
  if (!confirm("Supprimer cet article du stock ?")) return;
  state.stock = state.stock.filter((item) => item.id !== id);
  saveState();
}

// ==========================================
// 5. VENTES & ACOMPTES
// ==========================================
function populateVenteSelect() {
  const select = document.getElementById("vente-produit");
  if (!select) return;
  select.innerHTML = "";
  const dispo = state.stock.filter((p) => p.qte > 0);

  if (!dispo.length) {
    select.innerHTML = `<option value="">Aucune abaya disponible</option>`;
    document.getElementById("vente-paye").value = 0;
    return;
  }

  dispo.forEach((p) => {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = `${p.nom} (${p.pays}, T.${p.taille}) — Stock: ${p.qte} — ${formatGNF(p.prixVente)}`;
    select.appendChild(opt);
  });

  updateDefaultPaye();
}

function updateDefaultPaye() {
  const id = document.getElementById("vente-produit")?.value;
  const qte = parseInt(document.getElementById("vente-qte")?.value, 10) || 1;
  const prod = state.stock.find((p) => p.id === id);
  if (prod && document.getElementById("vente-paye")) {
    document.getElementById("vente-paye").value = prod.prixVente * qte;
  }
}

document.getElementById("vente-produit")?.addEventListener("change", updateDefaultPaye);
document.getElementById("vente-qte")?.addEventListener("input", updateDefaultPaye);

document.getElementById("vente-form")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const id = document.getElementById("vente-produit").value;
  const qte = parseInt(document.getElementById("vente-qte").value, 10);
  const cliente = document.getElementById("vente-cliente").value.trim();
  const mode = document.getElementById("vente-mode").value;
  const paye = parseFloat(document.getElementById("vente-paye").value) || 0;

  const prod = state.stock.find((p) => p.id === id);
  if (!prod || prod.qte < qte) {
    alert("Stock insuffisant !");
    return;
  }

  const total = prod.prixVente * qte;
  const reste = Math.max(0, total - paye);
  const beneficeBrut = (prod.prixVente - prod.coutRevient) * qte;

  prod.qte -= qte;

  const vente = {
    id: Date.now().toString(),
    date: new Date().toLocaleDateString("fr-FR"),
    cliente,
    produitId: prod.id,
    produitNom: prod.nom,
    pays: prod.pays,
    voyage: prod.voyage,
    qte,
    total,
    paye,
    reste,
    mode,
    beneficeBrut
  };

  state.ventes.unshift(vente);
  saveState();
  afficherRecu(vente);
  e.target.reset();
  document.getElementById("vente-qte").value = 1;
});

function afficherRecu(v) {
  const box = document.getElementById("recu-box");
  const ticket = document.getElementById("recu-imprimable");
  if (!box || !ticket) return;

  dernierRecuTexte =
`BINTOU SIM SIMAKAN — Reçu d'achat
Date : ${v.date}
Cliente : ${v.cliente}
Article : ${v.qte}x ${v.produitNom} (${v.pays})
Paiement : ${v.mode}
Total : ${formatGNF(v.total)}
Payé : ${formatGNF(v.paye)}
Reste à payer : ${formatGNF(v.reste)}`;

  ticket.innerHTML = `
    <div class="recu-entete">
      <h4>BINTOU SIM SIMAKAN</h4>
      <p class="hint" style="margin:2px 0 0;">Abayas • Dubaï, Turquie, Égypte, Inde</p>
      <p class="hint" style="margin:4px 0 0;">Reçu du ${v.date}</p>
    </div>
    <div class="recu-ligne"><span>Cliente :</span><strong>${v.cliente}</strong></div>
    <div class="recu-ligne"><span>Article :</span><span>${v.qte}x ${v.produitNom} (${v.pays})</span></div>
    <div class="recu-ligne"><span>Mode paiement :</span><span>${v.mode}</span></div>
    <div class="recu-ligne recu-total"><span>Total :</span><span>${formatGNF(v.total)}</span></div>
    <div class="recu-ligne"><span>Montant payé :</span><span>${formatGNF(v.paye)}</span></div>
    <div class="recu-ligne"><span>Reste à payer :</span><strong class="${v.reste > 0 ? "reste-due" : "sold-ok"}">${formatGNF(v.reste)}</strong></div>
    <div class="recu-pied">Merci pour votre confiance !</div>
  `;

  box.classList.remove("hidden");
}

document.getElementById("copier-recu")?.addEventListener("click", () => {
  if (!dernierRecuTexte) return;
  navigator.clipboard.writeText(dernierRecuTexte);
  alert("Reçu copié !");
});

document.getElementById("imprimer-recu")?.addEventListener("click", () => {
  window.print();
});

function solderVente(id) {
  const v = state.ventes.find((item) => item.id === id);
  if (!v) return;
  v.paye = v.total;
  v.reste = 0;
  saveState();
}

function supprimerVente(id) {
  if (!confirm("Supprimer cette vente de l'historique ?")) return;
  state.ventes = state.ventes.filter((item) => item.id !== id);
  saveState();
}

function renderVentes() {
  const container = document.getElementById("ventes-liste");
  if (!container) return;
  container.innerHTML = "";
  if (!state.ventes.length) {
    container.innerHTML = `<p class="hint">Aucune vente enregistrée.</p>`;
    return;
  }

  state.ventes.forEach((v) => {
    const div = document.createElement("div");
    div.className = "row-card";
    div.innerHTML = `
      <div>
        <strong>${v.cliente}</strong> — ${v.qte}x ${v.produitNom} <span class="badge">${v.pays}</span>
        <div class="hint" style="margin:4px 0 0;">${v.date} • ${v.mode} • Total: ${formatGNF(v.total)} • Payé: ${formatGNF(v.paye)}</div>
      </div>
      <div>
        ${
          v.reste > 0
            ? `<span class="reste-due">Reste: ${formatGNF(v.reste)}</span>
               <button class="btn-small" onclick="solderVente('${v.id}')">Solder</button>`
            : `<span class="sold-ok">Soldé</span>`
        }
        <button type="button" class="btn-danger" onclick="supprimerVente('${v.id}')">Supprimer</button>
      </div>
    `;
    container.appendChild(div);
  });
}

// ==========================================
// 6. FACTURES & REÇUS IMPRIMABLES
// ==========================================
function getNumeroFacture(venteId) {
  const idx = state.ventes.findIndex((v) => v.id === venteId);
  if (idx === -1) return "BSS-0001";
  return `BSS-${String(state.ventes.length - idx).padStart(4, "0")}`;
}

function populateDocumentsSelect() {
  const select = document.getElementById("doc-vente-select");
  const rendu = document.getElementById("doc-rendu");
  if (!select || !rendu) return;

  const ancienneValeur = select.value;
  select.innerHTML = "";

  if (!state.ventes.length) {
    select.innerHTML = `<option value="">Aucune vente disponible</option>`;
    rendu.innerHTML = `<p class="hint">Enregistre une vente pour générer une facture ou un reçu.</p>`;
    return;
  }

  state.ventes.forEach((v, index) => {
    const numDoc = `BSS-${String(state.ventes.length - index).padStart(4, "0")}`;
    const opt = document.createElement("option");
    opt.value = v.id;
    opt.textContent = `${numDoc} — ${v.cliente} (${v.date}) — ${formatGNF(v.total)}`;
    select.appendChild(opt);
  });

  if (ancienneValeur && state.ventes.some((v) => v.id === ancienneValeur)) {
    select.value = ancienneValeur;
  }

  renderDocumentSelectionne();
}

function renderDocumentSelectionne() {
  const select = document.getElementById("doc-vente-select");
  const typeEl = document.getElementById("doc-type");
  const rendu = document.getElementById("doc-rendu");
  if (!select || !typeEl || !rendu) return;

  const vente = state.ventes.find((v) => v.id === select.value);
  if (!vente) return;

  const numero = getNumeroFacture(vente.id);
  const typeDoc = typeEl.value;
  const prixUnitaire = vente.qte > 0 ? vente.total / vente.qte : vente.total;

  if (typeDoc === "facture") {
    rendu.innerHTML = `
      <div class="doc-papier">
        <div class="doc-entete">
          <div>
            <h3>BINTOU SIM SIMAKAN</h3>
            <p class="hint" style="margin:2px 0 0;">Abayas • Dubaï, Turquie, Égypte, Inde</p>
            <p class="hint" style="margin:2px 0 0;">Conakry, République de Guinée</p>
          </div>
          <div style="text-align:right;">
            <span class="doc-titre-badge">FACTURE N° ${numero}</span>
            <p class="hint" style="margin:6px 0 0;">Date : ${vente.date}</p>
          </div>
        </div>

        <div class="doc-ligne">
          <span><strong>Cliente :</strong> ${vente.cliente}</span>
          <span><strong>Mode de règlement :</strong> ${vente.mode}</span>
        </div>

        <table class="doc-table">
          <thead>
            <tr>
              <th>Désignation</th>
              <th>Origine</th>
              <th>Qté</th>
              <th>P.U.</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>${vente.produitNom}</td>
              <td>${vente.pays}</td>
              <td>${vente.qte}</td>
              <td>${formatGNF(prixUnitaire)}</td>
              <td>${formatGNF(vente.total)}</td>
            </tr>
          </tbody>
        </table>

        <div class="doc-totaux">
          <div class="doc-ligne doc-ligne-forte">
            <span>Total Facture :</span>
            <span>${formatGNF(vente.total)}</span>
          </div>
        </div>

        <div class="doc-pied">Merci pour votre fidélité — Bintou Sim Simakan</div>
      </div>
    `;
  } else {
    rendu.innerHTML = `
      <div class="doc-papier mode-recu">
        <div style="text-align:center; border-bottom:1px dashed var(--border); padding-bottom:10px; margin-bottom:12px;">
          <h4>BINTOU SIM SIMAKAN</h4>
          <p class="hint" style="margin:2px 0 0;">REÇU DE PAIEMENT • ${numero}</p>
          <p class="hint" style="margin:2px 0 0;">Date : ${vente.date}</p>
        </div>

        <div class="doc-ligne"><span>Cliente :</span><strong>${vente.cliente}</strong></div>
        <div class="doc-ligne"><span>Article :</span><span>${vente.qte}x ${vente.produitNom} (${vente.pays})</span></div>
        <div class="doc-ligne"><span>Mode :</span><span>${vente.mode}</span></div>
        <div class="doc-ligne doc-ligne-forte"><span>Total :</span><span>${formatGNF(vente.total)}</span></div>
        <div class="doc-ligne"><span>Encaissé :</span><span>${formatGNF(vente.paye)}</span></div>
        <div class="doc-ligne">
          <span>Reste dû :</span>
          <strong class="${vente.reste > 0 ? "reste-due" : "sold-ok"}">${formatGNF(vente.reste)}</strong>
        </div>

        <div class="doc-pied">Reçu valable pour votre commande — Merci !</div>
      </div>
    `;
  }
}

document.getElementById("doc-vente-select")?.addEventListener("change", renderDocumentSelectionne);
document.getElementById("doc-type")?.addEventListener("change", renderDocumentSelectionne);

document.getElementById("btn-imprimer-doc")?.addEventListener("click", () => {
  renderDocumentSelectionne();
  window.print();
});

document.getElementById("btn-copier-doc")?.addEventListener("click", () => {
  const texte = document.getElementById("doc-rendu")?.innerText.trim();
  if (!texte) return;
  navigator.clipboard.writeText(texte);
  alert("Document copié !");
});

// ==========================================
// 7. BOUTIQUE CLIENT & CODE MARCHAND + LIVRAISON (FIRESTORE)
// ==========================================
function loadMarchandConfig() {
  const om = document.getElementById("cfg-code-om");
  const momo = document.getElementById("cfg-code-momo");
  const wa = document.getElementById("cfg-whatsapp");
  if (!om || !momo || !wa) return;

  om.value = state.marchand.codeOM || "";
  momo.value = state.marchand.codeMoMo || "";
  wa.value = state.marchand.whatsapp || "";
}

document.getElementById("btn-save-marchand")?.addEventListener("click", () => {
  state.marchand = {
    codeOM: document.getElementById("cfg-code-om").value.trim() || "Non défini",
    codeMoMo: document.getElementById("cfg-code-momo").value.trim() || "Non défini",
    whatsapp: document.getElementById("cfg-whatsapp").value.trim().replace(/\s+/g, "")
  };
  saveState();
  alert("Codes marchands enregistrés et synchronisés !");
});

function populateBoutiqueClient() {
  const select = document.getElementById("cmd-produit");
  if (!select) return;

  const prev = select.value;
  select.innerHTML = "";
  const dispo = state.stock.filter((p) => p.qte > 0);

  if (!dispo.length) {
    select.innerHTML = `<option value="">Aucune abaya en stock actuellement</option>`;
    updateCommandeApercu();
    return;
  }

  dispo.forEach((p) => {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = `${p.nom} (${p.pays} • Taille ${p.taille}) — ${formatGNF(p.prixVente)} (${p.qte} dispo)`;
    select.appendChild(opt);
  });

  if (prev && dispo.some((p) => p.id === prev)) select.value = prev;
  updateCommandeApercu();
}

function updateCommandeApercu() {
  const box = document.getElementById("cmd-marchand-box");
  if (!box) return;

  const prodId = document.getElementById("cmd-produit")?.value;
  const qte = parseInt(document.getElementById("cmd-qte")?.value, 10) || 1;
  const fraisLivraison = parseFloat(document.getElementById("cmd-zone")?.value) || 0;
  const operateur = document.getElementById("cmd-operateur")?.value || "Orange Money";

  const prod = state.stock.find((p) => p.id === prodId);
  const sousTotal = prod ? prod.prixVente * qte : 0;
  const totalAPayer = sousTotal + fraisLivraison;

  const codeMarchand = operateur === "Orange Money"
    ? state.marchand.codeOM
    : state.marchand.codeMoMo;

  box.innerHTML = `
    <div style="margin-bottom:6px;">
      Articles : <strong>${formatGNF(sousTotal)}</strong> + Livraison : <strong>${formatGNF(fraisLivraison)}</strong>
      → Montant exact à déposer : <strong style="color:var(--accent); font-size:1.1rem;">${formatGNF(totalAPayer)}</strong>
    </div>
    <div>
      Code Marchand <strong>${operateur}</strong> (Bintou Sim Simakan) :
      <strong style="background:#fff; padding:3px 8px; border-radius:6px; border:1px solid #d6cdc3;">${codeMarchand}</strong>
      <span class="hint" style="display:block; margin-top:4px;">Effectue le dépôt sur ce code marchand puis saisis la référence SMS ci-dessus avant de valider.</span>
    </div>
  `;
}

["cmd-produit", "cmd-qte", "cmd-zone", "cmd-operateur"].forEach((id) => {
  document.getElementById(id)?.addEventListener("change", updateCommandeApercu);
  document.getElementById(id)?.addEventListener("input", updateCommandeApercu);
});

document.getElementById("commande-client-form")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const prodId = document.getElementById("cmd-produit").value;
  const qte = parseInt(document.getElementById("cmd-qte").value, 10);
  const nom = document.getElementById("cmd-nom").value.trim();
  const tel = document.getElementById("cmd-tel").value.trim();
  const zoneSelect = document.getElementById("cmd-zone");
  const fraisLivraison = parseFloat(zoneSelect.value) || 0;
  const zoneLabel = zoneSelect.options[zoneSelect.selectedIndex].text.split("—")[0].trim();
  const adresse = document.getElementById("cmd-adresse").value.trim();
  const operateur = document.getElementById("cmd-operateur").value;
  const refPaiement = document.getElementById("cmd-ref-paiement").value.trim();

  const prod = state.stock.find((p) => p.id === prodId);
  if (!prod || prod.qte < qte) {
    alert("Quantité indisponible en stock.");
    return;
  }

  const sousTotal = prod.prixVente * qte;
  const total = sousTotal + fraisLivraison;
  const numCmd = `CMD-${String(Date.now()).slice(-4)}`;

  const commande = {
    numero: numCmd,
    date: new Date().toLocaleDateString("fr-FR"),
    cliente: nom,
    telephone: tel,
    produitId: prod.id,
    produitNom: prod.nom,
    pays: prod.pays,
    taille: prod.taille,
    voyage: prod.voyage,
    qte,
    sousTotal,
    fraisLivraison,
    total,
    zone: zoneLabel,
    adresse,
    operateur,
    refPaiement,
    paiementConfirme: false,
    statutLivraison: "En attente vérification dépôt",
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };

  COMMANDES_COL.add(commande)
    .then(() => {
      const waNum = (state.marchand.whatsapp || "").replace(/\D/g, "");
      e.target.reset();
      document.getElementById("cmd-qte").value = 1;
      updateCommandeApercu();

      if (waNum && waNum !== "224620000000") {
        const msg = encodeURIComponent(
          `Bonjour Bintou Sim Simakan, je viens de passer la commande ${numCmd}:\n` +
          `• Cliente : ${nom} (${tel})\n` +
          `• Article : ${qte}x ${prod.nom} (T.${prod.taille})\n` +
          `• Livraison : ${zoneLabel} — ${adresse}\n` +
          `• Dépôt : ${formatGNF(total)} via ${operateur}\n` +
          `• Réf SMS : ${refPaiement}`
        );
        window.open(`https://wa.me/${waNum}?text=${msg}`, "_blank");
      } else {
        alert(`Commande ${numCmd} envoyée ! Elle apparaît maintenant dans Commandes & Livraison.`);
      }
    })
    .catch((err) => {
      console.error("Erreur envoi commande Firestore:", err);
      alert("Erreur lors de l'envoi de la commande. Vérifie ta connexion et Firestore.");
    });
});

function confirmerDepotCommande(cmdId) {
  const cmd = state.commandes.find((c) => c.id === cmdId);
  if (!cmd || cmd.paiementConfirme) return;

  const prod = state.stock.find((p) => p.id === cmd.produitId);
  if (!prod || prod.qte < cmd.qte) {
    alert("Stock insuffisant pour valider cette commande !");
    return;
  }

  prod.qte -= cmd.qte;
  const beneficeBrut = (prod.prixVente - prod.coutRevient) * cmd.qte;

  state.ventes.unshift({
    id: Date.now().toString(),
    date: new Date().toLocaleDateString("fr-FR"),
    cliente: `${cmd.cliente} (${cmd.numero})`,
    produitId: prod.id,
    produitNom: prod.nom,
    pays: prod.pays,
    voyage: prod.voyage,
    qte: cmd.qte,
    total: cmd.sousTotal,
    paye: cmd.sousTotal,
    reste: 0,
    mode: `${cmd.operateur} (Code Marchand • Réf: ${cmd.refPaiement})`,
    beneficeBrut
  });

  COMMANDES_COL.doc(cmdId).update({
    paiementConfirme: true,
    statutLivraison: "Payée — Prête à livrer"
  }).catch((err) => console.error("Erreur confirmation commande:", err));

  saveState();
  alert(`Dépôt confirmé pour ${cmd.numero} ! Stock mis à jour et facture/reçu prêts.`);
}

function changerStatutLivraison(cmdId, nouveauStatut) {
  COMMANDES_COL.doc(cmdId).update({
    statutLivraison: nouveauStatut
  }).catch((err) => console.error("Erreur statut livraison:", err));
}

function supprimerCommande(cmdId) {
  if (!confirm("Supprimer cette commande ?")) return;
  COMMANDES_COL.doc(cmdId).delete().catch((err) => console.error("Erreur suppression commande:", err));
}

function renderCommandes() {
  const container = document.getElementById("commandes-liste");
  if (!container) return;
  container.innerHTML = "";

  if (!state.commandes.length) {
    container.innerHTML = `<p class="hint">Aucune commande en ligne pour le moment.</p>`;
    return;
  }

  state.commandes.forEach((cmd) => {
    const badgeClass = cmd.statutLivraison === "Livrée"
      ? "cmd-badge-paye"
      : cmd.paiementConfirme
        ? "cmd-badge-livraison"
        : "cmd-badge-attente";

    const div = document.createElement("div");
    div.className = "row-card";
    div.innerHTML = `
      <div>
        <strong>${cmd.numero} — ${cmd.cliente}</strong> (${cmd.telephone})
        <span class="${badgeClass}" style="margin-left:8px;">${cmd.statutLivraison}</span>
        <div class="hint" style="margin:4px 0 0;">
          Article : <strong>${cmd.qte}x ${cmd.produitNom}</strong> (T.${cmd.taille}) •
          Livraison : ${cmd.zone} (${cmd.adresse})
        </div>
        <div class="hint" style="margin:4px 0 0;">
          Dépôt : <strong>${formatGNF(cmd.total)}</strong> via <strong>${cmd.operateur}</strong> •
          Réf SMS : <strong>${cmd.refPaiement}</strong>
        </div>
      </div>

      <div>
        ${
          !cmd.paiementConfirme
            ? `<button type="button" class="btn-small" onclick="confirmerDepotCommande('${cmd.id}')">Confirmer dépôt & Valider</button>`
            : cmd.statutLivraison !== "Livrée"
              ? `<button type="button" class="btn-secondary" onclick="changerStatutLivraison('${cmd.id}', 'En livraison')">En livraison</button>
                 <button type="button" class="btn-small" onclick="changerStatutLivraison('${cmd.id}', 'Livrée')">Marquer livrée</button>`
              : `<span class="sold-ok">Commande terminée</span>`
        }
        <button type="button" class="btn-danger" onclick="supprimerCommande('${cmd.id}')">Supprimer</button>
      </div>
    `;
    container.appendChild(div);
  });
}

// ==========================================
// 8. DÉPENSES & TABLEAU DE BORD & SAUVEGARDE
// ==========================================
document.getElementById("depense-form")?.addEventListener("submit", (e) => {
  e.preventDefault();
  state.depenses.unshift({
    id: Date.now().toString(),
    date: new Date().toLocaleDateString("fr-FR"),
    motif: document.getElementById("dep-motif").value.trim(),
    montant: parseFloat(document.getElementById("dep-montant").value) || 0
  });
  saveState();
  e.target.reset();
});

function supprimerDepense(id) {
  if (!confirm("Supprimer cette dépense ?")) return;
  state.depenses = state.depenses.filter((item) => item.id !== id);
  saveState();
}

function renderDepenses() {
  const container = document.getElementById("depenses-liste");
  if (!container) return;
  container.innerHTML = "";
  if (!state.depenses.length) {
    container.innerHTML = `<p class="hint">Aucune dépense enregistrée.</p>`;
    return;
  }
  state.depenses.forEach((d) => {
    const div = document.createElement("div");
    div.className = "row-card";
    div.innerHTML = `
      <div><strong>${d.motif}</strong><div class="hint" style="margin:2px 0 0;">${d.date}</div></div>
      <div>
        <strong>${formatGNF(d.montant)}</strong>
        <button type="button" class="btn-danger" onclick="supprimerDepense('${d.id}')">Supprimer</button>
      </div>
    `;
    container.appendChild(div);
  });
}

function renderDashboard() {
  const kpiEl = document.getElementById("kpi-cards");
  const paysEl = document.getElementById("stats-pays");
  const bilanEl = document.getElementById("voyages-bilan");
  if (!kpiEl || !paysEl || !bilanEl) return;

  const encaisse = state.ventes.reduce((acc, v) => acc + v.paye, 0);
  const acomptesDu = state.ventes.reduce((acc, v) => acc + v.reste, 0);
  const valeurStock = state.stock.reduce((acc, p) => acc + (p.qte * p.coutRevient), 0);
  const totalDepenses = state.depenses.reduce((acc, d) => acc + d.montant, 0);
  const beneficeBrutVentes = state.ventes.reduce((acc, v) => acc + v.beneficeBrut, 0);
  const beneficeNet = beneficeBrutVentes - totalDepenses;

  kpiEl.innerHTML = `
    <div class="kpi-card"><div class="kpi-label">Encaissé (Ventes)</div><div class="kpi-value">${formatGNF(encaisse)}</div></div>
    <div class="kpi-card"><div class="kpi-label">Acomptes à encaisser</div><div class="kpi-value reste-due">${formatGNF(acomptesDu)}</div></div>
    <div class="kpi-card"><div class="kpi-label">Valeur Stock (coût)</div><div class="kpi-value">${formatGNF(valeurStock)}</div></div>
    <div class="kpi-card"><div class="kpi-label">Bénéfice Net (après frais)</div><div class="kpi-value sold-ok">${formatGNF(beneficeNet)}</div></div>
  `;

  paysEl.innerHTML = PAYS_LISTE.map((pays) => {
    const piecesDispo = state.stock.filter((p) => p.pays === pays).reduce((s, p) => s + p.qte, 0);
    const caPays = state.ventes.filter((v) => v.pays === pays).reduce((s, v) => s + v.total, 0);
    return `
      <div class="pays-box">
        <strong>${pays}</strong>
        <p class="hint" style="margin:4px 0 0;">Stock : ${piecesDispo} pièce(s)</p>
        <p style="margin-top:6px;"><strong>Ventes :</strong> ${formatGNF(caPays)}</p>
      </div>
    `;
  }).join("");

  const voyagesMap = {};
  state.stock.forEach((p) => {
    if (!voyagesMap[p.voyage]) voyagesMap[p.voyage] = { investi: 0, ventes: 0 };
    voyagesMap[p.voyage].investi += p.qteInitiale * p.coutRevient;
  });
  state.ventes.forEach((v) => {
    if (!voyagesMap[v.voyage]) voyagesMap[v.voyage] = { investi: 0, ventes: 0 };
    voyagesMap[v.voyage].ventes += v.total;
  });

  const nomsVoyages = Object.keys(voyagesMap);
  bilanEl.innerHTML = nomsVoyages.length
    ? nomsVoyages.map((nom) => `
        <div class="row-card">
          <strong>${nom}</strong>
          <span>Investi : <strong>${formatGNF(voyagesMap[nom].investi)}</strong> • Ventes : <strong>${formatGNF(voyagesMap[nom].ventes)}</strong></span>
        </div>
      `).join("")
    : `<p class="hint">Ajoute un lot pour voir le bilan par voyage.</p>`;
}

document.getElementById("btn-export")?.addEventListener("click", () => {
  const payload = { ...state };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `bintou-sim-simakan-sauvegarde.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById("input-import")?.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const imported = JSON.parse(reader.result);
      state = {
        stock: imported.stock || [],
        ventes: imported.ventes || [],
        depenses: imported.depenses || [],
        commandes: state.commandes,
        marchand: imported.marchand || state.marchand
      };
      saveState();
      alert("Sauvegarde restaurée et synchronisée !");
    } catch {
      alert("Fichier JSON invalide.");
    }
  };
  reader.readAsText(file);
});

function activerVueClienteSeule() {
  const lockScreen = document.getElementById("lock-screen");
  const sidebar = document.querySelector(".sidebar");
  const content = document.querySelector(".content");

  if (lockScreen) lockScreen.style.display = "none";
  if (sidebar) sidebar.style.display = "none";
  if (content) {
    content.style.marginLeft = "0";
    content.style.width = "100%";
  }

  document.body.classList.add("mode-client-seul");
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
  document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
  document.getElementById("tab-boutique-client")?.classList.add("active");
  populateBoutiqueClient();
  updateCommandeApercu();
}

document.getElementById("btn-vue-client")?.addEventListener("click", () => {
  window.open("?client=1", "_blank");
});

function refreshAll() {
  renderDashboard();
  renderStock();
  populateVenteSelect();
  renderVentes();
  populateDocumentsSelect();
  loadMarchandConfig();
  populateBoutiqueClient();
  renderCommandes();
  renderDepenses();
}

refreshAll();
initLockScreen();
ecouterFirestoreEnTempsReel();

if (isModeClientUrl()) {
  activerVueClienteSeule();
}
