# 🚀 SFMC Companion — Guide Utilisateur

> Convertit automatiquement un Google Doc en bloc HTML email dans Salesforce Marketing Cloud.

---

## Avant de commencer

Vous aurez besoin de :

- Un **compte Google** (pour accéder à l'outil et à vos documents)
- Une **clé API Gemini** (gratuite) → [aistudio.google.com/apikey](https://aistudio.google.com/apikey)
- Vos **credentials SFMC** (fournis par votre admin SFMC) :
  - Subdomain
  - Client ID + Client Secret (API package)
  - ID du dossier Content Builder pour les blocs HTML
  - ID du dossier Content Builder pour les images

---

## 1. Configuration (première utilisation uniquement)

1. Ouvrez l'application et cliquez sur ⚙️ en haut à droite
2. Remplissez tous les champs SFMC et Gemini
3. Cliquez **Tester la connexion** pour vérifier chaque service
4. Cliquez **Sauvegarder la configuration**

> ⚠️ La configuration est sauvegardée sur votre compte — vous n'avez à le faire qu'une seule fois.

---

## 2. Préparer votre Google Doc

**✅ Compatible**
- Google Doc natif (format Google)
- Document à onglet unique
- Texte, titres H1/H2/H3, listes à puces/numérotées
- Images intégrées, tableaux, liens, notes de bas de page
- Boutons CTA (voir syntaxe ci-dessous)

**❌ Non compatible**
- Fichiers Word `.docx` importés dans Drive  
  → **Solution :** *Fichier → Enregistrer en tant que Google Docs* puis utiliser la copie
- Documents avec plusieurs onglets  
  → Seul le premier onglet est traité

---

## 3. Utiliser l'outil — étape par étape

### Étape 1 — URL du document
Copiez l'URL de votre Google Doc depuis la barre d'adresse et collez-la dans le champ **URL du Google Doc**.

### Étape 2 — Nom du bloc
Saisissez un nom dans **Nom du Bloc SFMC**.  
Un préfixe date `YYYYMMDD` est ajouté automatiquement (ex : `20260608 - Newsletter S23`).

> 💡 **Mise à jour d'un bloc existant ?** Collez l'ID SFMC de l'asset dans le champ **ID Asset** — le bloc sera mis à jour sans en créer un nouveau.

### Étape 3 — Template (optionnel)
Sélectionnez un template dans le menu **🎨 Template SFMC** pour que les styles typographiques (titres, corps de texte, liens) soient automatiquement alignés sur ce template.

### Étape 4 — Lancer
Cliquez sur **✨ TRAITER & POUSSER**.  
La conversion dure généralement **30 à 90 secondes** selon la taille du document.

---

## 4. Boutons CTA

Pour insérer un bouton cliquable, ajoutez cette ligne dans votre Google Doc :

```
[CTA: Texte du bouton | https://votre-lien.com | text:#ffffff | bg:#E30613]
```

| Paramètre | Description | Valeur par défaut |
|-----------|-------------|-------------------|
| Texte | Label affiché sur le bouton | — |
| URL | Lien cible du bouton | — |
| `text:` | Couleur du texte | `#ffffff` |
| `bg:` | Couleur de fond | `#E30613` |

**Exemple :**
```
[CTA: Découvrir l'offre | https://exemple.com | text:#fff | bg:#1a73e8]
```

---

## 5. Résultats

À la fin du traitement, l'outil affiche :

- ✅ L'**ID de l'asset SFMC** créé ou mis à jour → **à conserver** pour les prochaines mises à jour
- 📋 Le bouton **Copier le HTML généré** pour inspecter le code produit

---

## 6. Dépannage

| Erreur | Cause | Solution |
|--------|-------|----------|
| *"SFMC non configuré"* | Credentials manquants | Ouvrir ⚙️ Paramètres et remplir les champs |
| *"Impossible d'accéder au document"* | Doc DOCX ou non partagé | Convertir en Google Doc natif |
| *"Clé Gemini manquante"* | API key absente | Ajouter la clé dans ⚙️ Paramètres |
| *"HTML trop volumineux"* | Document trop long | Réduire le contenu ou le nombre d'images |
| *"SFMC Auth Fail"* | Client ID/Secret invalide | Vérifier les credentials dans SFMC |

---

## 7. Bonnes pratiques

- 📄 **Un doc = un bloc** — évitez les documents trop longs (> 20 pages)
- 🖼️ **Images** — utilisez des images de taille raisonnable (< 1 Mo chacune)
- 🔗 **Liens** — les liens insérés via *Insertion → Lien* dans Google Docs sont automatiquement convertis
- 🔄 **Modifications** — conservez toujours l'ID de l'asset pour mettre à jour plutôt que recréer
