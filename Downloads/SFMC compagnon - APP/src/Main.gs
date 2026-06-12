// =========================================================
// 🚀 MAIN.GS V2.0 : Add-on Entry Point
// =========================================================

function onOpen(e) {
  createMenu(e);
}

function onInstall(e) {
  onOpen(e);
}

function createMenu(e) {
  DocumentApp.getUi()
    .createAddonMenu()
    .addItem('✨ Ouvrir le Compagnon', 'openSidebar')
    .addToUi();
}

function openSidebar() {
  var html = HtmlService.createTemplateFromFile('Sidebar')
    .evaluate()
    .setTitle('🚀 SFMC Companion')
    .setWidth(420);
  DocumentApp.getUi().showSidebar(html);
}

/**
 * Point d'entrée Web App — accessible via URL directe.
 * Sert la même interface Sidebar sans passer par Google Docs.
 */
function doGet(e) {
  return HtmlService.createTemplateFromFile('Sidebar')
    .evaluate()
    .setTitle('🚀 SFMC Companion')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// =========================================================
// Fonctions exposées au front-end (google.script.run)
// =========================================================

/**
 * Lance le processus complet de conversion + push SFMC.
 * Guard : vérifie la config avant tout.
 */
function triggerFullProcess(config) {
  Utils.clearLogs();

  var validation = Utils.validateConfig();
  if (!validation.ok) {
    throw new Error(
      '⚙️ Configuration incomplète. Champs manquants : ' +
      validation.missing.join(', ') +
      '. Cliquez sur ⚙️ Paramètres.'
    );
  }

  Utils.log('🚀 Démarrage V2.0...', 5);
  try {
    return Controller_App.executeProcess(config);
  } catch (e) {
    Utils.error('🔥 ECHEC CRITIQUE : ' + e.message);
    throw e;
  }
}

/** Polling du statut depuis la Sidebar. */
function getProcessStatus() {
  return Utils.getStatus();
}

/** Retourne la config (masquée) pour pré-remplir le formulaire settings. */
function getSettings() {
  return Utils.getUserConfig();
}

/** Sauvegarde les settings depuis le formulaire settings. */
function saveSettings(settings) {
  return Utils.saveUserConfig(settings);
}

/** Indique si l'app est configurée (pour l'affichage initial de la Sidebar). */
function checkIsConfigured() {
  return Utils.isConfigured();
}

/** Teste la connexion SFMC (depuis la page settings). */
function testSFMCConnection() {
  return Service_SFMC.testConnection();
}

/** Teste la connexion Gemini (depuis la page settings). */
function testGeminiConnection() {
  return Service_AI.testConnection();
}

/** Retourne la liste des templates email SFMC disponibles [{id, name}]. */
function getSFMCTemplates() {
  return Service_SFMC.getTemplates();
}

/** Retourne les globalStyles d'un template SFMC par ID (h1/h2/h3/body/links/buttons). */
function getSFMCTemplateStyles(templateId) {
  return Service_SFMC.getTemplateStyles(templateId);
}

/**
 * DIAGNOSTIC : retourne le assetType complet d'un asset par ID.
 * Utiliser dans la console Apps Script pour identifier le bon type à filtrer.
 * Exemple : diagAssetType(736215)
 */
function diagAssetType(assetId) {
  var token  = Service_SFMC.getToken();
  var config = Service_SFMC.getConfig();
  var res    = UrlFetchApp.fetch(
    config.restUrl + '/asset/v1/content/assets/' + assetId,
    { method: 'get', headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true }
  );
  var json = JSON.parse(res.getContentText());
  var info = {
    id:          json.id,
    name:        json.name,
    assetTypeId: json.assetType && json.assetType.id,
    assetTypeName: json.assetType && json.assetType.name,
    hasGlobalStyles: !!(json.meta && json.meta.globalStyles)
  };
  console.log(JSON.stringify(info, null, 2));
  return info;
}

// =========================================================
// Workspace Add-on : Homepage Card (pont vers la sidebar HTML)
// =========================================================

/**
 * Retourne une carte minimale affichée dans le panneau Workspace Add-on.
 * Un seul bouton : ouvre la vraie sidebar HTML.
 */
function onHomepage(e) {
  var isConfigured = Utils.isConfigured();

  var section = CardService.newCardSection();

  if (!isConfigured) {
    section.addWidget(
      CardService.newTextParagraph()
        .setText('⚙️ <b>Configuration requise</b><br>Clique sur le bouton ci-dessous pour configurer tes credentials SFMC et Gemini.')
    );
  } else {
    section.addWidget(
      CardService.newTextParagraph()
        .setText('✅ Prêt à convertir ton Google Doc en bloc SFMC.')
    );
  }

  section.addWidget(
    CardService.newButtonSet()
      .addButton(
        CardService.newTextButton()
          .setText('✨ Ouvrir SFMC Companion')
          .setBackgroundColor('#43a047')
          .setTextButtonStyle(CardService.TextButtonStyle.FILLED)
          .setOnClickAction(
            CardService.newAction().setFunctionName('openSidebarFromCard')
          )
      )
  );

  return CardService.newCardBuilder()
    .setName('SFMC Companion')
    .addSection(section)
    .build();
}

/**
 * Action appelée depuis la carte — ouvre la sidebar HTML.
 */
function openSidebarFromCard(e) {
  openSidebar();
  return CardService.newActionResponseBuilder()
    .setNotification(
      CardService.newNotification().setText('SFMC Companion ouvert !')
    )
    .build();
}
