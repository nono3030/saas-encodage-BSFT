// =========================================================
// 🧠 CONTROLLER V2.0 : Orchestrateur (base V53)
// =========================================================

var Controller_App = {

  executeProcess: function(config) {
    console.time('TotalProcess');

    // --- Préfixe date (YYYYMMDD) sur le nom d'asset ---
    var today      = new Date();
    var yyyy       = today.getFullYear();
    var mm         = String(today.getMonth() + 1).padStart(2, '0');
    var dd         = String(today.getDate()).padStart(2, '0');
    var datePrefix = yyyy + mm + dd;

    if (config.assetName && config.assetName.trim() !== '') {
      if (!config.assetName.startsWith(datePrefix)) {
        config.assetName = datePrefix + ' - ' + config.assetName.trim();
      }
    } else if (!config.assetId) {
      throw new Error('⚠️ Vous devez donner un NOM pour créer un nouveau bloc.');
    }

    // --- 1. SCAN du document ---
    Utils.log('🔍 Scan du document...', 10);
    var doc;
    if (config.docId) {
      doc = DocumentApp.openById(config.docId);
    } else {
      doc = DocumentApp.getActiveDocument();
    }
    var scanResult = Service_Scanner.extractContent(doc.getBody(), config.docId);
    Utils.log('✅ Scan terminé.', 30);

    // --- 2. MODE TEMPLATE : récupère infos SFMC (slots + globalStyles) ---
    var templateInfo = null;
    if (config.templateId) {
      Utils.log('🎨 Récupération des infos du template SFMC...', 13);
      try {
        templateInfo = Service_SFMC.getTemplateInfo(config.templateId);
        if (templateInfo) {
          // Strip les styles inline du Doc (le template fournit les siens)
          scanResult.htmlRaw = Controller_App._stripTypoStyles(scanResult.htmlRaw);
          Utils.log('✅ Template prêt (slot: "' + templateInfo.slotName + '"). Styles inline supprimés.', 18);
        } else {
          Utils.log('⚠️ Template introuvable → mode freeform.', 18);
        }
      } catch (e) {
        console.error('Template info fetch error:', e);
        Utils.log('⚠️ Erreur récupération template → mode freeform.', 18);
      }
    } else if (config.templateMode) {
      Utils.log('🎨 Mode Template : suppression styles inline typographiques...', 15);
      scanResult.htmlRaw = Controller_App._stripTypoStyles(scanResult.htmlRaw);
    }

    // --- 2b. NETTOYAGE IA ---
    Utils.log('🤖 Nettoyage IA (Gemini)...', 40);
    var finalHtml = '';
    try {
      finalHtml = Service_AI.processHtml(scanResult.htmlRaw);
      Utils.log('✅ IA : Succès.', 60);
    } catch (e) {
      console.error('❌ ERREUR IA : ', e);
      Utils.log('⚠️ IA échouée → utilisation du HTML brut.', 60);
      finalHtml = scanResult.htmlRaw;
    }

    // --- 3. UPLOAD IMAGES ---
    Utils.log('🖼️ Upload des images vers SFMC...', 70);
    var images      = scanResult.images || {};
    var tokens      = Object.keys(images);
    var tokenUrlMap = {};
    var imgCount    = 0;

    for (var i = 0; i < tokens.length; i++) {
      var token = tokens[i];
      try {
        var url = Service_SFMC.uploadImage(
          images[token].blob,
          images[token].name,
          images[token].hash
        );
        tokenUrlMap[token] = url;
        if (finalHtml.indexOf(token) !== -1) {
          finalHtml = finalHtml.split(token).join(url);
        }
        imgCount++;
      } catch (e) {
        console.error('Upload Fail:', e);
        Utils.log('❌ Erreur upload image : ' + images[token].name);
      }
    }

    // Images dans les tableaux (tokens Drive)
    var tableImages = scanResult.tableImages || [];
    if (tableImages.length > 0) {
      Utils.log('🔄 Sync ' + tableImages.length + ' image(s) de tableaux...', 80);
      for (var k = 0; k < tableImages.length; k++) {
        var tk       = tableImages[k];
        var finalUrl = tokenUrlMap[tk];
        if (finalUrl) {
          finalHtml = finalHtml.replace('{{DRIVE_IMG_' + k + '}}', finalUrl);
        }
      }
    }

    Utils.log('✅ ' + imgCount + ' image(s) traitée(s).', 85);

    // --- 3.5. INJECTION STYLES TEMPLATE (inline pour compatibilité email clients) ---
    if (templateInfo && templateInfo.globalStyles) {
      Utils.log('🎨 Injection des styles du template...', 88);
      finalHtml = Controller_App._applyTemplateStyles(finalHtml, templateInfo.globalStyles);
    }

    // --- 4. PUSH SFMC (freeformblock, toujours) ---
    // Les styles du template sont déjà appliqués inline par _applyTemplateStyles.
    Utils.log('☁️ Envoi vers SFMC...', 90);
    try {
      var res = Service_SFMC.upsertAsset(finalHtml, config.assetName, config.assetId);
      Utils.log('🎉 TERMINÉ ! Asset ID : ' + res.id, 100);
      console.timeEnd('TotalProcess');
      return {
        success:     true,
        assetId:     res.id,
        assetName:   res.name,
        previewHtml: finalHtml
      };
    } catch (e) {
      console.error('❌ SFMC PUSH ERROR : ', e);
      Utils.log('❌ Erreur envoi : ' + e.message, 0);
      return { success: false, error: e.message };
    }
  },

  // -------------------------------------------------------
  // MODE TEMPLATE : Injecte les globalStyles SFMC en inline
  // Applique h1/h2/h3 → balises correspondantes
  //          body     → <p> et <li>
  //          links    → <a>
  // Les styles du template écrasent les éventuels styles inline résiduels.
  // -------------------------------------------------------
  _applyTemplateStyles: function(html, globalStyles) {
    if (!globalStyles) return html;

    // Convertit un objet style SFMC en chaîne CSS inline
    function objToCss(styleObj) {
      return Object.keys(styleObj).map(function(k) {
        return k + ':' + styleObj[k];
      }).join(';');
    }

    // Injecte les styles sur toutes les occurrences d'un tag HTML
    // Strategy : styles existants d'abord, styles template à la fin (ils gagnent)
    function injectOnTag(h, tagName, styleObj) {
      var newCss = objToCss(styleObj);
      return h.replace(new RegExp('<(' + tagName + ')(\\s[^>]*)?>', 'gi'), function(match, tag, attrs) {
        attrs = attrs || '';
        var existing = '';
        var m = attrs.match(/style="([^"]*)"/i);
        if (m) {
          existing = m[1].replace(/;+$/, '');
          attrs    = attrs.replace(/\s*style="[^"]*"/i, '');
        }
        var merged = (existing ? existing + ';' : '') + newCss;
        return '<' + tag + (attrs ? attrs : '') + ' style="' + merged + '">';
      });
    }

    // Headings
    ['h1', 'h2', 'h3'].forEach(function(tag) {
      if (globalStyles[tag]) html = injectOnTag(html, tag, globalStyles[tag]);
    });

    // Body → paragraphes et items de liste
    if (globalStyles.body) {
      html = injectOnTag(html, 'p',  globalStyles.body);
      html = injectOnTag(html, 'li', globalStyles.body);
    }

    // Links
    if (globalStyles.links) html = injectOnTag(html, 'a', globalStyles.links);

    return html;
  },

  // -------------------------------------------------------
  // MODE TEMPLATE : Supprime les styles typographiques inline
  // Garde : text-align, background-color, border, width, padding
  // Supprime : color, font-family, font-size, line-height, etc.
  // -------------------------------------------------------
  _stripTypoStyles: function(html) {
    var REMOVE = ['color', 'font-family', 'font-size', 'font-weight', 'line-height',
                  'letter-spacing', 'text-decoration', 'font-style'];

    // Sur balises block typographiques : h1-h6, p, li, ul, ol
    html = html.replace(/<(h[1-6]|p|li|ul|ol)(\s[^>]*)?>/gi, function(match, tag, attrs) {
      if (!attrs) return match;
      attrs = attrs.replace(/style="([^"]*)"/i, function(styleMatch, styleVal) {
        var parts = styleVal.split(';').filter(function(rule) {
          var prop = rule.split(':')[0].trim().toLowerCase();
          return rule.trim() !== '' && REMOVE.indexOf(prop) === -1;
        });
        return parts.length > 0 ? 'style="' + parts.join(';') + '"' : '';
      });
      return '<' + tag + attrs + '>';
    });

    // Supprime les <span style="..."> qui ne contiennent que des props typographiques
    html = html.replace(/<span\s+style="([^"]*)">/gi, function(match, styleVal) {
      var parts = styleVal.split(';').filter(function(rule) {
        var prop = rule.split(':')[0].trim().toLowerCase();
        return rule.trim() !== '' && REMOVE.indexOf(prop) === -1;
      });
      return parts.length > 0 ? '<span style="' + parts.join(';') + '">' : '<span>';
    });

    return html;
  }

};
