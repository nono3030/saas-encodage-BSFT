// =========================================================
// ☁️ SERVICE SFMC V2.0 : Config dynamique par utilisateur
// =========================================================

var Service_SFMC = {

  // -------------------------------------------------------
  // CONFIG & AUTH
  // -------------------------------------------------------

  /**
   * Lit la config SFMC depuis UserProperties.
   * Lève une erreur claire si le subdomain est absent.
   */
  getConfig: function() {
    var sub = Utils.getRaw('SFMC_SUBDOMAIN');
    if (!sub) throw new Error('SFMC non configuré. Ouvrez ⚙️ Paramètres.');
    return {
      authUrl:         'https://' + sub + '.auth.marketingcloudapis.com/v2/token',
      restUrl:         'https://' + sub + '.rest.marketingcloudapis.com',
      contentFolderId: parseInt(Utils.getRaw('SFMC_CONTENT_FOLDER_ID'), 10),
      imagesFolderId:  parseInt(Utils.getRaw('SFMC_IMAGES_FOLDER_ID'),  10)
    };
  },

  /**
   * Récupère un token OAuth SFMC, mis en cache 15 min par utilisateur.
   * UserCache garantit l'isolation entre clients.
   */
  getToken: function() {
    var cache = CacheService.getUserCache();
    var cached = cache.get('SFMC_ACCESS_TOKEN');
    if (cached && cached !== 'undefined') return cached;

    var config  = this.getConfig();
    var payload = {
      grant_type:    'client_credentials',
      client_id:     Utils.getRaw('SFMC_CLIENT_ID'),
      client_secret: Utils.getRaw('SFMC_CLIENT_SECRET')
    };
    var options = {
      method:          'post',
      contentType:     'application/json',
      payload:         JSON.stringify(payload),
      muteHttpExceptions: true
    };
    var res  = UrlFetchApp.fetch(config.authUrl, options);
    var code = res.getResponseCode();
    if (code !== 200) {
      throw new Error('SFMC Auth Fail (' + code + ') : ' + res.getContentText().substring(0, 300));
    }
    var json = JSON.parse(res.getContentText());
    cache.put('SFMC_ACCESS_TOKEN', json.access_token, 900);
    return json.access_token;
  },

  // -------------------------------------------------------
  // TEST DE CONNEXION (appelé depuis la page Settings)
  // -------------------------------------------------------
  testConnection: function() {
    try {
      var token  = this.getToken();
      var config = this.getConfig();
      var res = UrlFetchApp.fetch(
        config.restUrl + '/asset/v1/content/assets?$pageSize=1',
        { method: 'get', headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true }
      );
      if (res.getResponseCode() === 200) {
        return { ok: true, message: '✅ Connexion SFMC réussie !' };
      }
      return {
        ok: false,
        message: '❌ SFMC Error ' + res.getResponseCode() + ' : ' + res.getContentText().substring(0, 200)
      };
    } catch (e) {
      return { ok: false, message: '❌ ' + e.message };
    }
  },

  // -------------------------------------------------------
  // RECHERCHE D'ASSETS
  // -------------------------------------------------------
  findAssetIdByName: function(name, assetTypeId) {
    if (!name) return null;
    var token  = this.getToken();
    var config = this.getConfig();
    var filter = 'name%20eq%20\'' + encodeURIComponent(name) + '\'';
    if (assetTypeId) filter += '%20and%20assetType.id%20eq%20' + assetTypeId;
    var endpoint = config.restUrl + '/asset/v1/content/assets?$filter=' + filter;
    try {
      var res  = UrlFetchApp.fetch(endpoint, {
        method: 'get', headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true
      });
      var json = JSON.parse(res.getContentText());
      if (json.items && json.items.length > 0) return json.items[0].id;
    } catch (e) { console.warn('findAssetIdByName failed', e); }
    return null;
  },

  findAssetUrlByName: function(name) {
    if (!name) return null;
    var token  = this.getToken();
    var config = this.getConfig();
    var endpoint = config.restUrl +
      '/asset/v1/content/assets?$filter=name%20eq%20\'' + encodeURIComponent(name) + '\'';
    try {
      var res = UrlFetchApp.fetch(endpoint, {
        method: 'get', headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true
      });
      if (res.getResponseCode() === 200) {
        var json = JSON.parse(res.getContentText());
        if (json.items && json.items.length > 0) return json.items[0].fileProperties.publishedURL;
      }
    } catch (e) {}
    return null;
  },

  // -------------------------------------------------------
  // UPLOAD IMAGE
  // -------------------------------------------------------
  uploadImage: function(blob, rawName, hash) {
    var token  = this.getToken();
    var config = this.getConfig();
    var base64 = Utilities.base64Encode(blob.getBytes());

    // Nettoyage du nom de fichier
    var parts     = rawName.split('.');
    var ext       = parts.length > 1 ? parts.pop().toLowerCase() : 'jpg';
    var cleanName = parts.join('.').replace(/[^a-zA-Z0-9\-_ ]/g, '').trim().substring(0, 40);
    if (!cleanName) cleanName = 'Img';
    var finalName = cleanName + '_' + hash.substring(0, 6) + '.' + ext;

    // Déduplification : si l'image existe déjà, retourner son URL
    var existingUrl = this.findAssetUrlByName(finalName);
    if (existingUrl) return existingUrl;

    // Déterminer le type SFMC
    var typeId = 23; var typeName = 'jpeg';
    if (ext.indexOf('png') !== -1) { typeId = 28; typeName = 'png'; }
    else if (ext.indexOf('gif') !== -1) { typeId = 20; typeName = 'gif'; }

    var payload = {
      name:      finalName,
      assetType: { name: typeName, id: typeId },
      file:      base64,
      category:  { id: config.imagesFolderId }
    };

    var res  = UrlFetchApp.fetch(config.restUrl + '/asset/v1/content/assets', {
      method:      'post',
      headers:     { Authorization: 'Bearer ' + token },
      contentType: 'application/json',
      payload:     JSON.stringify(payload),
      muteHttpExceptions: true
    });
    var json = JSON.parse(res.getContentText());

    if (json.fileProperties) return json.fileProperties.publishedURL;

    // Fallback si conflit de nom : suffixe timestamp
    if (json.message && json.message.indexOf('unique') !== -1) {
      payload.name = cleanName + '_' + new Date().getTime() + '.' + ext;
      var retry = UrlFetchApp.fetch(config.restUrl + '/asset/v1/content/assets', {
        method:      'post',
        headers:     { Authorization: 'Bearer ' + token },
        contentType: 'application/json',
        payload:     JSON.stringify(payload)
      });
      return JSON.parse(retry.getContentText()).fileProperties.publishedURL;
    }

    throw new Error('Image Upload Failed: ' + (json.message || JSON.stringify(json)));
  },

  // -------------------------------------------------------
  // TEMPLATES : Liste + Styles
  // -------------------------------------------------------

  /**
   * Retourne la liste des templates email disponibles dans SFMC.
   * Pagine automatiquement jusqu'à 500 résultats.
   * Filtre par assetType.id = 207 (templatebasedemail) — plus fiable que le filtre par nom.
   * @returns {Array} [{id, name}]
   */
  getTemplates: function() {
    try {
      var token     = this.getToken();
      var config    = this.getConfig();
      var allItems  = [];
      var page      = 1;
      var pageSize  = 200;   // max SFMC = 200
      var maxItems  = 500;   // sécurité anti-boucle infinie

      while (allItems.length < maxItems) {
        var endpoint = config.restUrl +
          '/asset/v1/content/assets' +
          '?$filter=assetType.id%20eq%204' +   // 4 = template (master template avec globalStyles)
          '&$page=' + page +
          '&$pagesize=' + pageSize +
          '&$orderby=name%20asc';

        var res  = UrlFetchApp.fetch(endpoint, {
          method: 'get', headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true
        });
        var json = JSON.parse(res.getContentText());
        var items = json.items || [];

        if (items.length === 0) break;

        for (var i = 0; i < items.length; i++) {
          allItems.push({ id: items[i].id, name: items[i].name });
        }

        // Pas de page suivante si on a tout reçu
        var totalCount = json.count || json.totalCount || items.length;
        if (allItems.length >= totalCount || items.length < pageSize) break;

        page++;
      }

      return allItems;
    } catch (e) {
      console.warn('getTemplates failed:', e);
      return [];
    }
  },

  /**
   * Retourne les infos complètes d'un template :
   *   globalStyles  — styles h1/h2/h3/body/links/buttons
   *   slotName      — premier slot (ex: "banner")
   *   slots         — liste de tous les slots
   */
  getTemplateInfo: function(templateId) {
    if (!templateId) return null;
    try {
      var token  = this.getToken();
      var config = this.getConfig();
      var res    = UrlFetchApp.fetch(
        config.restUrl + '/asset/v1/content/assets/' + templateId,
        { method: 'get', headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true }
      );
      var json  = JSON.parse(res.getContentText());
      var slots = json.slots ? Object.keys(json.slots) : [];
      return {
        globalStyles: (json.meta && json.meta.globalStyles) || null,
        slots:        slots,
        slotName:     slots.length > 0 ? slots[0] : 'body'
      };
    } catch (e) {
      console.warn('getTemplateInfo failed:', e);
      return null;
    }
  },

  /** Alias rétrocompat */
  getTemplateStyles: function(templateId) {
    var info = this.getTemplateInfo(templateId);
    return info ? info.globalStyles : null;
  },

  // -------------------------------------------------------
  // UPSERT ASSET HTML (Content Block freeformblock)
  // -------------------------------------------------------
  upsertAsset: function(html, name, assetId) {
    var token    = this.getToken();
    var config   = this.getConfig();
    var endpoint = config.restUrl + '/asset/v1/content/assets';
    var method   = 'post';

    // Chercher un asset existant par ID ou par nom
    var targetId = assetId || this.findAssetIdByName(name);

    var payload = {
      name:      name,
      assetType: { name: 'freeformblock', id: 195 },
      content:   html,
      category:  { id: config.contentFolderId }
    };

    if (targetId) {
      console.log('🔄 Update Bloc (PATCH) ID: ' + targetId);
      endpoint += '/' + targetId;
      method    = 'patch';
      // En PATCH : on n'envoie pas category/assetType (immutables)
      delete payload.category;
      delete payload.assetType;
    } else {
      console.log('✨ Create Bloc (POST) : ' + name);
    }

    // Vérification taille payload (limite SFMC ~4MB)
    var payloadStr = JSON.stringify(payload);
    var sizeKB = Math.round(payloadStr.length / 1024);
    console.log('📦 Taille payload : ' + sizeKB + ' KB');
    if (sizeKB > 3500) {
      throw new Error('HTML trop volumineux (' + sizeKB + ' KB). Limite SFMC ~4MB. Réduisez le contenu du document.');
    }

    var res  = UrlFetchApp.fetch(endpoint, {
      method:           method,
      headers:          { Authorization: 'Bearer ' + token },
      contentType:      'application/json',
      payload:          payloadStr,
      muteHttpExceptions: true,
      timeoutInSeconds: 60
    });
    var code    = res.getResponseCode();
    var rawBody = res.getContentText();

    if (!rawBody || rawBody.trim() === '') {
      throw new Error('SFMC a renvoyé une réponse vide (HTTP ' + code + '). Payload trop grand ou timeout.');
    }

    var json = JSON.parse(rawBody);

    if (code >= 200 && code < 300) {
      return { id: json.id, name: json.name, success: true };
    }

    console.error('❌ SFMC Error Response:', json);
    throw new Error(json.message || 'Unknown SFMC Error (HTTP ' + code + ')');
  },

  // -------------------------------------------------------
  // UPSERT TEMPLATE EMAIL (type 207 = templatebasedemail)
  //
  // ÉTAPE 2 du mode template.
  // Crée ou met à jour un email basé sur le template SFMC sélectionné.
  // Le freeformblock (blockId) est déjà créé/mis à jour en étape 1.
  // Le bloc est référencé dans le slot du template par son ID SFMC réel.
  // -------------------------------------------------------
  upsertTemplateEmail: function(blockId, name, assetId, templateId, slotName) {
    var token  = this.getToken();
    var config = this.getConfig();

    // Chercher l'email existant par ID ou par nom+type 207
    var targetId = assetId || this.findAssetIdByName(name, 207);
    var endpoint = config.restUrl + '/asset/v1/content/assets';
    var method   = 'post';

    // Structure du slot : le bloc est référencé par son ID SFMC
    var slots = {};
    slots[slotName] = {
      blocks: {
        'block0': {
          id:        parseInt(blockId, 10),
          assetType: { name: 'freeformblock', id: 195 }
        }
      }
    };

    var payload = {
      name:      name,
      assetType: { name: 'templatebasedemail', id: 207 },
      template:  { id: parseInt(templateId, 10) },
      slots:     slots,
      category:  { id: config.contentFolderId }
    };

    if (targetId) {
      console.log('🔄 PATCH templatebasedemail ID: ' + targetId);
      endpoint += '/' + targetId;
      method    = 'patch';
      delete payload.assetType;
      delete payload.category;
    } else {
      console.log('✨ POST templatebasedemail : ' + name);
    }

    var payloadStr = JSON.stringify(payload);
    var sizeKB     = Math.round(payloadStr.length / 1024);
    console.log('📦 Payload email template : ' + sizeKB + ' KB');

    var res  = UrlFetchApp.fetch(endpoint, {
      method:           method,
      headers:          { Authorization: 'Bearer ' + token },
      contentType:      'application/json',
      payload:          payloadStr,
      muteHttpExceptions: true,
      timeoutInSeconds: 60
    });
    var code    = res.getResponseCode();
    var rawBody = res.getContentText();

    // Fallback PATCH→POST si l'email a été supprimé dans SFMC
    if (code === 404 && method === 'patch') {
      console.warn('⚠️ Email introuvable → recréation POST.');
      endpoint = config.restUrl + '/asset/v1/content/assets';
      payload.assetType = { name: 'templatebasedemail', id: 207 };
      payload.category  = { id: config.contentFolderId };
      res     = UrlFetchApp.fetch(endpoint, {
        method: 'post', headers: { Authorization: 'Bearer ' + token },
        contentType: 'application/json', payload: JSON.stringify(payload),
        muteHttpExceptions: true, timeoutInSeconds: 60
      });
      code    = res.getResponseCode();
      rawBody = res.getContentText();
    }

    if (!rawBody || rawBody.trim() === '') throw new Error('SFMC réponse vide (HTTP ' + code + ').');
    var json = JSON.parse(rawBody);
    if (code >= 200 && code < 300) return { id: json.id, name: json.name, success: true };

    console.error('❌ SFMC templatebasedemail error:', json);
    throw new Error(json.message || 'SFMC Error HTTP ' + code);
  }

};
