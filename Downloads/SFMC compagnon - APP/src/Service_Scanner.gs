// =========================================================
// 🔍 SERVICE SCANNER V53 : Drive Export + Fallback Manuel
// =========================================================

var Service_Scanner = {

  imageData:       {},
  driveTables:     [],
  tableImagesQueue: [],
  useDriveExport:  false,
  footnotesData:   [],
  ctaCounter:      1,

  ALLOWED_FONTS: [
    'Arial', 'Arial Black', 'Calibri', 'Comic Sans MS', 'Courier New',
    'Georgia', 'Impact', 'Lucida Console', 'Lucida Sans Unicode',
    'Palatino Linotype', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'
  ],

  // -------------------------------------------------------
  // 1. EXPORT DRIVE (pour tables riches)
  // -------------------------------------------------------
  initDriveExport: function() {
    console.time('DriveExport');
    this.useDriveExport = false;
    this.driveTables    = [];
    try {
      var docId  = this._currentDocId || DocumentApp.getActiveDocument().getId();
      var url    = 'https://www.googleapis.com/drive/v3/files/' + docId + '/export?mimeType=text/html';
      var token  = ScriptApp.getOAuthToken();
      var res    = UrlFetchApp.fetch(url, {
        headers:            { Authorization: 'Bearer ' + token },
        muteHttpExceptions: true
      });
      var code = res.getResponseCode();
      if (code === 200) {
        var html       = res.getContentText();
        var imgCounter = 0;
        // Remplacer les images base64 par des tokens légers
        html = html.replace(/src="data:image\/[^"]+"/g, function() {
          return 'src="{{DRIVE_IMG_' + (imgCounter++) + '}}" style="display:block; border:0; max-width:100%; height:auto;"';
        });
        var matches      = html.match(/<table\b[^>]*>[\s\S]*?<\/table>/gim);
        this.driveTables = matches || [];
        this.useDriveExport = true;
        console.log('✅ Drive Export OK : ' + this.driveTables.length + ' tableau(x).');
      } else {
        console.warn('⚠️ Drive Export Échec (Code ' + code + ').');
        if (code === 403) {
          Utils.log('⚠️ Doc trop lourd pour l\'export Drive (>10 Mo). Fallback manuel.', 10);
        }
      }
    } catch (e) {
      console.error('❌ Exception Drive Export : ', e);
    }
    console.timeEnd('DriveExport');
  },

  // -------------------------------------------------------
  // 2. SCAN PRINCIPAL
  // -------------------------------------------------------
  extractContent: function(body, docId) {
    if (docId) this._currentDocId = docId;
    this.imageData        = {};
    this.tableImagesQueue = [];
    this.footnotesData    = [];
    this.ctaCounter       = 1;

    this.initDriveExport();

    var sb          = [];
    var numChildren = body.getNumChildren();
    var tableIndex  = 0;

    for (var i = 0; i < numChildren; i++) {
      var child = body.getChild(i);
      var type  = child.getType();
      try {

        // --- PARAGRAPHE ---
        if (type === DocumentApp.ElementType.PARAGRAPH) {
          var pText    = child.asParagraph().getText();
          var cleanText = pText.trim();

          // Détection CTA multi-lignes
          if (cleanText.startsWith('[CTA:')) {
            var fullCta = pText;
            if (!cleanText.endsWith(']')) {
              var look = i + 1;
              while (look < numChildren) {
                var next = body.getChild(look);
                if (next.getType() === DocumentApp.ElementType.PARAGRAPH) {
                  var nextText = next.asParagraph().getText();
                  fullCta += ' ' + nextText;
                  if (nextText.trim().endsWith(']')) { i = look; break; }
                } else { break; }
                look++;
              }
            }
            sb.push(this.processCustomCTA(fullCta));
          } else {
            sb.push(this.processParagraph(child.asParagraph()));
          }
        }

        // --- TABLEAU ---
        else if (type === DocumentApp.ElementType.TABLE) {
          if (this.useDriveExport && tableIndex < this.driveTables.length) {
            var startIdx  = this.tableImagesQueue.length;
            this.scanImagesInTable(child.asTable());
            var newTokens = this.tableImagesQueue.slice(startIdx);
            var t         = this.driveTables[tableIndex];
            for (var k = 0; k < newTokens.length; k++) {
              t = t.replace(/\{\{DRIVE_IMG_\d+\}\}/, newTokens[k]);
            }
            // Nettoyage HTML Drive
            t = t.replace(/class="[^"]*"/g, '')
              .replace(/<p[^>]*>/g,  '<div style="margin:0;">')
              .replace(/<\/p>/g,     '</div>')
              .replace('<table', '<table width="100%" border="0" cellspacing="0" cellpadding="0" style="border-collapse:collapse; margin-bottom:15px;"');
            sb.push(t);
            tableIndex++;
          } else {
            sb.push(this.processTableManual(child.asTable()));
          }
        }

        // --- LISTE ---
        else if (type === DocumentApp.ElementType.LIST_ITEM) {
          sb.push(this.processListItem(child.asListItem()));
        }

        // --- SÉPARATEUR HORIZONTAL ---
        else if (type === DocumentApp.ElementType.HORIZONTAL_RULE) {
          sb.push('<hr style="border:0; border-top:1px solid #cccccc; margin:20px 0;" />');
        }

      } catch (e) { console.error('Scan Err ' + i, e); }
    }

    // --- SOURCES (footnotes) ---
    if (this.footnotesData.length > 0) {
      sb.push('<br><hr style="border:0; border-top:1px solid #eee; margin:20px 0;"><p style="font-size:12px; color:#666;"><b>Sources :</b></p>');
      for (var f = 0; f < this.footnotesData.length; f++) {
        sb.push('<p style="font-size:11px; color:#999; margin:0 0 5px 0;">[' + (f + 1) + '] ' + this.footnotesData[f] + '</p>');
      }
    }

    return {
      htmlRaw:     sb.join('\n'),
      images:      this.imageData,
      tableImages: this.tableImagesQueue
    };
  },

  // -------------------------------------------------------
  // 3. FALLBACK MANUEL pour les tableaux
  // -------------------------------------------------------
  processTableManual: function(table) {
    var sb = [];
    sb.push('<table width="100%" border="0" cellpadding="5" cellspacing="0" role="presentation" style="border-collapse:collapse; margin-bottom:15px;">');
    for (var r = 0; r < table.getNumRows(); r++) {
      var row = table.getRow(r);
      sb.push('<tr>');
      for (var c = 0; c < row.getNumCells(); c++) {
        var cell       = row.getCell(c);
        var atts       = cell.getAttributes();
        var styleParts = [];

        var bg = atts[DocumentApp.Attribute.BACKGROUND_COLOR];
        if (bg && bg !== '#ffffff' && bg !== null) {
          styleParts.push('background-color:' + bg);
        }

        // Bordures : 4 côtés
        var sides = [
          { wKey: DocumentApp.Attribute.BORDER_WIDTH_TOP,    cKey: DocumentApp.Attribute.BORDER_COLOR_TOP,    css: 'border-top' },
          { wKey: DocumentApp.Attribute.BORDER_WIDTH_BOTTOM, cKey: DocumentApp.Attribute.BORDER_COLOR_BOTTOM, css: 'border-bottom' },
          { wKey: DocumentApp.Attribute.BORDER_WIDTH_LEFT,   cKey: DocumentApp.Attribute.BORDER_COLOR_LEFT,   css: 'border-left' },
          { wKey: DocumentApp.Attribute.BORDER_WIDTH_RIGHT,  cKey: DocumentApp.Attribute.BORDER_COLOR_RIGHT,  css: 'border-right' }
        ];
        sides.forEach(function(s) {
          var width = atts[s.wKey] || 0;
          var color = atts[s.cKey];
          if ((width === 0 || width === null) && color && color !== '#ffffff' && color !== null) {
            width = 1; // Force 1pt si couleur présente
          }
          if (width > 0) {
            var finalColor = (color && color !== null) ? color : '#000000';
            styleParts.push(s.css + ':' + width + 'pt solid ' + finalColor);
          }
        });

        var styleAttr = styleParts.length > 0 ? ' style="' + styleParts.join(';') + '"' : '';
        sb.push('<td valign="top"' + styleAttr + '>');
        for (var k = 0; k < cell.getNumChildren(); k++) {
          var ch = cell.getChild(k);
          if      (ch.getType() === DocumentApp.ElementType.PARAGRAPH)   sb.push(this.processParagraph(ch.asParagraph()));
          else if (ch.getType() === DocumentApp.ElementType.INLINE_IMAGE) sb.push(this.processInlineImage(ch.asInlineImage(), DocumentApp.HorizontalAlignment.CENTER));
          else if (ch.getType() === DocumentApp.ElementType.LIST_ITEM)   sb.push(this.processListItem(ch.asListItem()));
        }
        sb.push('</td>');
      }
      sb.push('</tr>');
    }
    sb.push('</table>');
    return sb.join('');
  },

  // -------------------------------------------------------
  // 4. IMAGES DANS LES TABLEAUX (pour Drive Export)
  // -------------------------------------------------------
  scanImagesInTable: function(table) {
    for (var r = 0; r < table.getNumRows(); r++) {
      var row = table.getRow(r);
      for (var c = 0; c < row.getNumCells(); c++) {
        var cell = row.getCell(c);
        for (var k = 0; k < cell.getNumChildren(); k++) {
          var child = cell.getChild(k);
          if (child.getType() === DocumentApp.ElementType.PARAGRAPH) {
            var p = child.asParagraph();
            for (var z = 0; z < p.getNumChildren(); z++) {
              var el = p.getChild(z);
              if (el.getType() === DocumentApp.ElementType.INLINE_IMAGE) {
                var token = this.registerImage(el.asInlineImage(), false);
                this.tableImagesQueue.push(token);
              }
            }
          }
        }
      }
    }
  },

  // -------------------------------------------------------
  // 5. PARAGRAPHES
  // -------------------------------------------------------
  processParagraph: function(p) {
    var align = p.getAlignment();

    // Image seule dans le paragraphe
    if (p.getNumChildren() === 1 && p.getChild(0).getType() === DocumentApp.ElementType.INLINE_IMAGE) {
      return this.processInlineImage(p.getChild(0).asInlineImage(), align);
    }

    // Images flottantes (positionnées)
    var imgBuffer = '';
    var posImages = p.getPositionedImages();
    for (var i = 0; i < posImages.length; i++) {
      var posImg = posImages[i];
      var layout = posImg.getLayout();
      imgBuffer += (layout === DocumentApp.PositionedLayout.WRAP_TEXT)
        ? this.processPositionedImage(posImg, 'float')
        : this.processPositionedImage(posImg, 'center');
    }

    if (p.getNumChildren() === 0 && imgBuffer === '') return '';

    var css = [];
    if (align === DocumentApp.HorizontalAlignment.CENTER) css.push('text-align:center');
    if (align === DocumentApp.HorizontalAlignment.RIGHT)  css.push('text-align:right');

    // Récupérer le premier enfant TEXT pour couleur/font
    var textChild = null;
    for (var k = 0; k < p.getNumChildren(); k++) {
      if (p.getChild(k).getType() === DocumentApp.ElementType.TEXT) {
        textChild = p.getChild(k).asText();
        break;
      }
    }

    var heading = p.getHeading();
    var tag     = 'p';
    if (heading !== DocumentApp.ParagraphHeading.NORMAL) {
      if (heading === DocumentApp.ParagraphHeading.HEADING1) tag = 'h1';
      else if (heading === DocumentApp.ParagraphHeading.HEADING2) tag = 'h2';
      else if (heading === DocumentApp.ParagraphHeading.HEADING3) tag = 'h3';
      if (textChild) {
        var color = textChild.getForegroundColor(0);
        var font  = textChild.getFontFamily(0);
        if (color && color !== '#000000') css.push('color:' + color);
        if (font && this.ALLOWED_FONTS.indexOf(font) !== -1) css.push('font-family:' + font + ',sans-serif');
      }
    } else {
      var indent = p.getIndentStart();
      if (indent > 10) css.push('padding-left:' + Math.round(indent) + 'pt');
    }

    var styleAttr = css.length > 0 ? ' style="' + css.join(';') + '"' : '';
    return imgBuffer + '<' + tag + styleAttr + '>' + this.processTextContent(p, tag !== 'p') + '</' + tag + '>';
  },

  // -------------------------------------------------------
  // 6. TEXTE RICHE (gras, italique, couleurs, liens, footnotes)
  // -------------------------------------------------------
  processTextContent: function(container, isParentHeading) {
    var sb          = '';
    var numChildren = container.getNumChildren();
    for (var i = 0; i < numChildren; i++) {
      var child = container.getChild(i);

      if (child.getType() === DocumentApp.ElementType.TEXT) {
        var text    = child.asText();
        var str     = text.getText();
        var indices = text.getTextAttributeIndices();
        for (var j = 0; j < indices.length; j++) {
          var start = indices[j];
          var end   = (j + 1 < indices.length) ? indices[j + 1] : str.length;
          var part  = str.substring(start, end);
          var atts  = text.getAttributes(start);
          var url   = atts[DocumentApp.Attribute.LINK_URL];

          // Liens SFMC internes (raccourci https://sfmc/...)
          if (url && url.indexOf('https://sfmc/') === 0) {
            url = url.replace('https://sfmc/', '');
          }

          var prefix = ''; var suffix = '';
          if (url)              { prefix += '<a href="' + url + '" style="color:#0000EE;text-decoration:underline;">'; suffix = '</a>' + suffix; }
          if (atts.BOLD)        { prefix += '<b>';  suffix = '</b>'  + suffix; }
          if (atts.ITALIC)      { prefix += '<i>';  suffix = '</i>'  + suffix; }
          if (atts.UNDERLINE && !url) { prefix += '<u>'; suffix = '</u>' + suffix; }
          if (atts.STRIKETHROUGH)     { prefix += '<s>'; suffix = '</s>' + suffix; }

          var spanStyle = [];
          if (!isParentHeading) {
            if (atts.FOREGROUND_COLOR && atts.FOREGROUND_COLOR !== '#000000') {
              spanStyle.push('color:' + atts.FOREGROUND_COLOR);
            }
            if (atts.FONT_FAMILY && this.ALLOWED_FONTS.indexOf(atts.FONT_FAMILY) !== -1) {
              spanStyle.push('font-family:' + atts.FONT_FAMILY + ',sans-serif');
            }
          }
          if (atts.BACKGROUND_COLOR && atts.BACKGROUND_COLOR !== '#ffffff' && atts.BACKGROUND_COLOR !== null) {
            spanStyle.push('background-color:' + atts.BACKGROUND_COLOR);
          }
          if (spanStyle.length > 0) { prefix += '<span style="' + spanStyle.join(';') + '">'; suffix = '</span>' + suffix; }

          part = part.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          sb += prefix + part + suffix;
        }
      }

      else if (child.getType() === DocumentApp.ElementType.INLINE_IMAGE) {
        sb += this.processInlineImage(child.asInlineImage(), null);
      }

      else if (child.getType() === DocumentApp.ElementType.FOOTNOTE) {
        var footnote  = child.asFootnote();
        var fnContent = '';
        var fnCount   = footnote.getFootnoteContents().getNumChildren();
        for (var f = 0; f < fnCount; f++) {
          var fnChild = footnote.getFootnoteContents().getChild(f);
          if (fnChild.getType() === DocumentApp.ElementType.PARAGRAPH) {
            fnContent += fnChild.asParagraph().getText() + ' ';
          }
        }
        this.footnotesData.push(fnContent.trim());
        sb += '<sup>[' + this.footnotesData.length + ']</sup>';
      }
    }
    return sb;
  },

  // -------------------------------------------------------
  // 7. IMAGES
  // -------------------------------------------------------
  processInlineImage: function(img, align) {
    var token  = this.registerImage(img, false);
    var w      = img.getWidth();
    var altText = 'Image';
    try { altText = img.getAltTitle() || 'Image'; } catch (e) {}
    var imgTag = '<img src="' + token + '" alt="' + altText + '" width="' + w +
      '" style="display:block; border:0; height:auto; width:100%; max-width:' + w + 'px;" />';
    if (align === DocumentApp.HorizontalAlignment.CENTER) {
      return '<table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom:15px;"><tr><td align="center">' + imgTag + '</td></tr></table>';
    }
    return imgTag;
  },

  processPositionedImage: function(img, mode) {
    var token  = this.registerImage(img, true);
    var w      = img.getWidth();
    var altText = 'Image';
    try { altText = img.getTitle() || img.getDescription() || 'Image'; } catch (e) {}
    if (mode === 'float') {
      return '<img src="' + token + '" alt="' + altText + '" width="' + w +
        '" style="float:left; display:block; padding:0 15px 10px 0; border:0; height:auto; width:100%; max-width:' + w + 'px;" />';
    }
    var imgTag = '<img src="' + token + '" alt="' + altText + '" width="' + w +
      '" style="display:block; border:0; height:auto; width:100%; max-width:' + w + 'px;" />';
    return '<table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom:15px;"><tr><td align="center">' + imgTag + '</td></tr></table>';
  },

  registerImage: function(img, isPositioned) {
    var blob = img.getBlob();
    var md5  = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, blob.getBytes());
    var hash  = Utils.bytesToHex(md5);
    var token = '{{IMG_' + hash + '}}';
    var alt   = 'Image';
    try {
      alt = isPositioned
        ? (img.getTitle() || img.getDescription() || 'Image')
        : (img.getAltTitle() || 'Image');
    } catch (e) {}
    if (!alt || alt.trim() === '') alt = 'Image';
    this.imageData[token] = { blob: blob, name: alt, hash: hash };
    return token;
  },

  // -------------------------------------------------------
  // 8. LISTES
  // -------------------------------------------------------
  processListItem: function(li) {
    var glyph     = li.getGlyphType();
    var isOrdered = (glyph === DocumentApp.GlyphType.NUMBER || glyph === DocumentApp.GlyphType.DIGIT);
    var tag       = isOrdered ? 'ol' : 'ul';
    return '<' + tag + '><li style="margin-bottom:10px;">' + this.processTextContent(li, false) + '</li></' + tag + '>';
  },

  // -------------------------------------------------------
  // 9. CTA PERSONNALISÉ
  // -------------------------------------------------------
  processCustomCTA: function(rawString) {
    try {
      var clean   = rawString.replace(/[\r\n\v\f\t]+/g, ' ').trim();
      var content = clean.replace('[CTA:', '').replace(']', '').trim();
      var parts   = content.split('|');
      var label      = parts[0] ? parts[0].trim() : 'Cliquez';
      var url        = parts[1] ? parts[1].trim() : '#';
      var textColor  = '#ffffff';
      var bgColor    = '#E30613';
      for (var i = 2; i < parts.length; i++) {
        var p = parts[i].trim();
        if (p.toLowerCase().startsWith('text:')) textColor = p.split(':')[1].trim();
        if (p.toLowerCase().startsWith('bg:'))   bgColor   = p.split(':')[1].trim();
      }
      var aliasName = 'Bouton ' + this.ctaCounter++;
      return '<table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin:20px 0;"><tr><td align="center">' +
        '<table border="0" cellspacing="0" cellpadding="0"><tr>' +
        '<td align="center" bgcolor="' + bgColor + '" style="border-radius:4px; padding:12px 25px;">' +
        '<a href="' + url + '" target="_blank" alias="' + aliasName + '" conversion="true" title="' + label + '" ' +
        'style="font-family:Arial,sans-serif; font-size:16px; font-weight:bold; color:' + textColor + '; text-decoration:none; display:inline-block;">' +
        label + '</a></td></tr></table></td></tr></table>';
    } catch (e) { return ''; }
  }

};
