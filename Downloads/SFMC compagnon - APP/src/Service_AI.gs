// =========================================================
// 🤖 SERVICE AI V2.0 : Gemini 2.0 Flash
// =========================================================

var Service_AI = {

  // Modèle stable, rapide et économique
  MODEL: 'gemini-2.5-flash',

  _getKey: function() {
    var key = Utils.getRaw('GEMINI_API_KEY');
    if (!key) throw new Error('Clé Gemini manquante. Ouvrez ⚙️ Paramètres.');
    return key;
  },

  _buildUrl: function() {
    return 'https://generativelanguage.googleapis.com/v1beta/models/' +
      this.MODEL + ':generateContent?key=' + this._getKey();
  },

  // -------------------------------------------------------
  // TEST DE CONNEXION (appelé depuis la page Settings)
  // -------------------------------------------------------
  testConnection: function() {
    try {
      var url = this._buildUrl();
      var payload = { contents: [{ parts: [{ text: 'Réponds uniquement par le mot: OK' }] }] };
      var options = {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify(payload),
        muteHttpExceptions: true,
        timeoutInSeconds: 30
      };
      var response = UrlFetchApp.fetch(url, options);
      var json = JSON.parse(response.getContentText());
      if (json.candidates && json.candidates.length > 0) {
        return { ok: true, message: '✅ Gemini opérationnel !' };
      }
      return {
        ok: false,
        message: '❌ Réponse inattendue : ' + JSON.stringify(json).substring(0, 200)
      };
    } catch (e) {
      return { ok: false, message: '❌ ' + e.message };
    }
  },

  // -------------------------------------------------------
  // TRAITEMENT HTML (appelé par le Controller)
  // -------------------------------------------------------
  processHtml: function(rawHtml) {
    var url = this._buildUrl();

    var prompt =
      'CONTEXTE : Robot assembleur HTML Emailing.\n' +
      'INPUT : Code HTML généré depuis un Google Doc.\n' +
      'MISSION (une seule) :\n' +
      '1. CORRIGE les listes : Regroupe les <li> consécutifs dans un seul <ul> ou <ol>\n' +
      '   selon la balise ouvrante fournie. Fusionne les listes adjacentes de même type.\n' +
      '2. NE TOUCHE RIEN D\'AUTRE : ni styles, ni tables, ni images, ni <hr>, ni titres.\n' +
      '3. NE COUPE PAS LE TEXTE. Renvoie la totalité du HTML sans markdown.\n\n' +
      'CODE :\n' + rawHtml;

    // Limite : Gemini 2.5 Flash gère ~800K tokens mais Apps Script plafonne à ~50MB
    // On tronque prudemment à 600KB de HTML brut
    var MAX_HTML_BYTES = 600000;
    if (rawHtml.length > MAX_HTML_BYTES) {
      console.warn('⚠️ HTML trop grand (' + Math.round(rawHtml.length/1024) + ' KB) → tronqué à 600KB pour Gemini.');
      rawHtml = rawHtml.substring(0, MAX_HTML_BYTES) + '\n<!-- [TRONQUÉ] -->';
      prompt = prompt.replace('CODE A TRAITER :\n' + rawHtml, 'CODE A TRAITER :\n' + rawHtml);
    }

    var payload = { contents: [{ parts: [{ text: prompt }] }] };
    var options = {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
      timeoutInSeconds: 300
    };

    var response = UrlFetchApp.fetch(url, options);
    var json = JSON.parse(response.getContentText());

    if (!json.candidates) {
      throw new Error('Gemini Error: ' + JSON.stringify(json).substring(0, 300));
    }

    var cleanHtml = json.candidates[0].content.parts[0].text;
    // Nettoyer les éventuels blocs de code markdown retournés par Gemini
    return cleanHtml.replace(/```html/g, '').replace(/```/g, '').trim();
  }

};
