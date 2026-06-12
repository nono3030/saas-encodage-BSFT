// =========================================================
// 🛠️ UTILS V2.0 : Logs + Config Manager (UserProperties)
// =========================================================

var Utils = {

  // -------------------------------------------------------
  // LOGS & PROGRESS
  // -------------------------------------------------------
  log: function(msg, progress) {
    console.log(msg);
    var cache = CacheService.getUserCache();
    var current = cache.get('PROCESS_LOGS') || '';
    if (current.length > 50000) current = current.substring(10000);
    cache.put('PROCESS_LOGS', current + '\n> ' + msg, 600);
    if (progress !== undefined) cache.put('PROCESS_PROG', progress.toString(), 600);
  },

  error: function(msg) {
    this.log('❌ ' + msg);
    console.error(msg);
  },

  clearLogs: function() {
    var cache = CacheService.getUserCache();
    cache.remove('PROCESS_LOGS');
    cache.remove('PROCESS_PROG');
  },

  getStatus: function() {
    var cache = CacheService.getUserCache();
    return {
      logs:     cache.get('PROCESS_LOGS') || '',
      progress: parseInt(cache.get('PROCESS_PROG') || '0')
    };
  },

  // -------------------------------------------------------
  // HELPERS
  // -------------------------------------------------------
  bytesToHex: function(bytes) {
    return bytes.map(function(b) {
      return ('0' + (b & 0xFF).toString(16)).slice(-2);
    }).join('');
  },

  // -------------------------------------------------------
  // CONFIG MANAGER — UserProperties (isolation par utilisateur)
  // -------------------------------------------------------

  /** Clés requises pour fonctionner */
  REQUIRED_KEYS: [
    'SFMC_SUBDOMAIN',
    'SFMC_CLIENT_ID',
    'SFMC_CLIENT_SECRET',
    'SFMC_CONTENT_FOLDER_ID',
    'SFMC_IMAGES_FOLDER_ID',
    'GEMINI_API_KEY'
  ],

  /**
   * Sauvegarde les settings envoyés depuis le front.
   * Les champs masqués (contenant '••••') sont ignorés pour
   * ne pas écraser le vrai secret avec le placeholder.
   */
  saveUserConfig: function(settings) {
    var props = PropertiesService.getUserProperties();
    var toSave = {};
    this.REQUIRED_KEYS.forEach(function(key) {
      var val = settings[key];
      if (val !== undefined && val !== null) {
        val = val.toString().trim();
        // Ignorer si vide ou si c'est un placeholder masqué
        if (val !== '' && val.indexOf('••••') === -1) {
          toSave[key] = val;
        }
      }
    });
    props.setProperties(toSave);
    return { ok: true };
  },

  /**
   * Retourne la config pour le front (secrets masqués).
   * Les champs vides = non configurés (affichage placeholder).
   */
  getUserConfig: function() {
    var props = PropertiesService.getUserProperties();
    var config = {};
    this.REQUIRED_KEYS.forEach(function(key) {
      var val = props.getProperty(key) || '';
      // Masquer les secrets : ne montrer que les 4 derniers chars
      if ((key.indexOf('SECRET') !== -1 || key.indexOf('KEY') !== -1) && val !== '') {
        config[key] = '••••' + val.slice(-4);
      } else {
        config[key] = val;
      }
    });
    return config;
  },

  /**
   * Lire une clé brute côté serveur (jamais envoyée au front).
   */
  getRaw: function(key) {
    return PropertiesService.getUserProperties().getProperty(key) || '';
  },

  /**
   * Vérifie que toutes les clés requises sont présentes.
   * Retourne { ok: true } ou { ok: false, missing: [...] }
   */
  validateConfig: function() {
    var props = PropertiesService.getUserProperties();
    var missing = this.REQUIRED_KEYS.filter(function(key) {
      return !props.getProperty(key);
    });
    return { ok: missing.length === 0, missing: missing };
  },

  /**
   * Indique si l'app est configurée (pour le front au chargement).
   */
  isConfigured: function() {
    return this.validateConfig().ok;
  }

};
