# Website Archiver - Archiveur de Site Web

Ce projet permet d'archiver un site web complet en HTML statique, incluant tous ses assets (images, vidéos, sons, polices, CSS, JS).

## Structure

- `index.ts` - Crawler qui extrait tous les liens d'un site et génère un sitemap JSON
- `archiver.ts` - Classe principale qui télécharge et archive le contenu des pages
- `archive.ts` - Script d'exécution pour lancer l'archivage depuis un sitemap

## Installation

```bash
npm install
```

## Utilisation

### Étape 1: Générer le sitemap (liste des liens)

```bash
npx ts-node index.ts <domaine> [profondeur_max]
```

Exemple:
```bash
npx ts-node index.ts www.denominateurs-communs.ch 5
```

Cela va générer un fichier `sitemap_www_denominateurs-communs_ch.json` contenant tous les liens du site.

### Étape 2: Archiver le site

```bash
npx ts-node archive.ts <sitemap.json> [dossier_sortie]
```

Exemple:
```bash
npx ts-node archive.ts sitemap_www_denominateurs-communs_ch.json ./mon_archive
```

## Fonctionnalités

L'archiveur télécharge et gère:

- ✅ **Contenu HTML** - Toutes les pages avec réécriture des liens
- ✅ **Images** - PNG, JPG, GIF, SVG, WebP, ICO, etc.
- ✅ **Vidéos** - MP4, WebM, OGG, etc.
- ✅ **Audio** - MP3, WAV, OGG, FLAC, etc.
- ✅ **Polices** - WOFF, WOFF2, TTF, OTF, EOT
- ✅ **CSS** - Feuilles de style externes
- ✅ **JavaScript** - Fichiers JS externes
- ✅ **Favicons** - Icônes de site

## Structure de sortie

```
archived_site/
├── www.example.com/
│   ├── index.html
│   ├── page1/
│   │   └── index.html
│   ├── page2.html
│   └── _assets/
│       ├── images/
│       ├── fonts/
│       ├── css/
│       └── js/
└── archive_manifest.json
```

## API - Classe SiteArchiver

```typescript
import { SiteArchiver } from "./archiver.js"

// Créer un archiveur
const archiver = new SiteArchiver('./output_dir')

// Archiver depuis une liste de liens
await archiver.archiveLinks([
  'https://example.com',
  'https://example.com/page1',
])

// Ou archiver depuis un sitemap JSON
await archiver.archiveFromSitemap('sitemap.json')
```

## Notes

- Les URLs relatives sont converties en chemins locaux
- Les assets dupliqués ne sont téléchargés qu'une fois
- Le manifeste JSON contient un résumé de l'archive
- La concurrence par défaut est de 5 requêtes simultanées
