import { parse } from "node-html-parser"
import * as path from "path"
import * as fs from "fs"

interface AssetInfo {
  url: string
  type: 'image' | 'video' | 'audio' | 'font' | 'css' | 'js' | 'other'
  localPath?: string
}

interface ArchivedPage {
  url: string
  htmlContent: string
  assets: AssetInfo[]
  archivedAt: Date
}

interface ArchiveResult {
  domain: string
  totalPages: number
  totalAssets: number
  outputDir: string
  pages: ArchivedPage[]
}

export class SiteArchiver {
  private outputDir: string
  private visitedPages = new Set<string>()
  private allAssets = new Map<string, string>() // URL -> local path
  private pages: ArchivedPage[] = []

  constructor(outputDir: string = './archived_site') {
    this.outputDir = outputDir
  }

  /**
   * Normalise une URL pour qu'elle soit absolue
   */
  private normalizeUrl(href: string, baseUrl: URL): string | null {
    try {
      if (
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        href.startsWith("javascript:") ||
        href.startsWith("data:")
      ) {
        return null
      }

      // URL protocol-relative
      if (href.startsWith("//")) {
        href = baseUrl.protocol + href
      }

      const absoluteUrl = new URL(href, baseUrl)
      return absoluteUrl.href
    } catch {
      return null
    }
  }

  /**
   * Détermine le type d'un asset en fonction de son URL ou content-type
   */
  private getAssetType(url: string, contentType?: string | null): AssetInfo['type'] {
    const lowerUrl = url.toLowerCase()
    
    if (contentType?.includes('image/') || 
        /\.(png|jpg|jpeg|gif|svg|webp|ico|bmp|avif)$/i.test(lowerUrl)) {
      return 'image'
    }
    if (contentType?.includes('video/') || 
        /\.(mp4|webm|ogg|mov|avi|wmv)$/i.test(lowerUrl)) {
      return 'video'
    }
    if (contentType?.includes('audio/') || 
        /\.(mp3|wav|ogg|flac|m4a)$/i.test(lowerUrl)) {
      return 'audio'
    }
    if (contentType?.includes('font/') || 
        /\.(woff|woff2|ttf|otf|eot)$/i.test(lowerUrl)) {
      return 'font'
    }
    if (contentType?.includes('text/css') || lowerUrl.endsWith('.css')) {
      return 'css'
    }
    if (contentType?.includes('javascript') || lowerUrl.endsWith('.js')) {
      return 'js'
    }
    return 'other'
  }

  /**
   * Convertit une URL en chemin de fichier local
   */
  private urlToLocalPath(url: string, baseUrl: URL): string {
    const parsed = new URL(url)
    let pathname = parsed.pathname
    
    // Si c'est la racine, on utilise index.html
    if (pathname === '/') {
      pathname = '/index.html'
    }
    
    // Nettoyer le pathname
    pathname = pathname.replace(/\?.*$/, '') // Remove query params
    
    // Construire le chemin relatif au domaine
    const relativePath = pathname.startsWith('/') ? pathname.slice(1) : pathname
    
    // Créer le répertoire si nécessaire
    const fullPath = path.join(this.outputDir, parsed.hostname, relativePath)
    
    // S'assurer que le fichier a une extension .html pour les pages
    if (!path.extname(fullPath)) {
      return fullPath + '/index.html'
    }
    
    return fullPath
  }

  /**
   * Convertit une URL d'asset en chemin de fichier local
   */
  private assetUrlToLocalPath(url: string, pageUrl: string): string {
    const parsedUrl = new URL(url)
    const parsedPage = new URL(pageUrl)
    
    // Chemin basé sur le domaine et le chemin de l'asset
    const relativePath = parsedUrl.pathname.startsWith('/') 
      ? parsedUrl.pathname.slice(1) 
      : parsedUrl.pathname
    
    // Nettoyer des query params
    const cleanPath = relativePath.replace(/\?.*$/, '')
    
    // Créer un chemin unique
    const assetDir = path.join(this.outputDir, parsedUrl.hostname, '_assets')
    const fileName = path.basename(cleanPath) || `asset_${Date.now()}`
    
    return path.join(assetDir, fileName)
  }

  /**
   * Télécharge un asset (image, vidéo, son, font, css, js)
   */
  private async fetchAsset(url: string): Promise<{ buffer: Buffer; contentType: string | null } | null> {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible SiteArchiver/1.0)',
        },
      })

      if (!response.ok) {
        console.warn(`⚠️  Status ${response.status} pour l'asset ${url}`)
        return null
      }

      const contentType = response.headers.get('content-type')
      const buffer = Buffer.from(await response.arrayBuffer())
      
      return { buffer, contentType }
    } catch (error) {
      console.warn(`⚠️  Erreur lors du fetch de l'asset ${url}:`, error instanceof Error ? error.message : error)
      return null
    }
  }

  /**
   * Sauvegarde un asset localement
   */
  private async saveAsset(url: string, pageUrl: string): Promise<string | null> {
    // Vérifier si déjà téléchargé
    if (this.allAssets.has(url)) {
      return this.allAssets.get(url)!
    }

    const assetData = await this.fetchAsset(url)
    if (!assetData) {
      return null
    }

    const localPath = this.assetUrlToLocalPath(url, pageUrl)
    
    // Créer le répertoire parent
    const dir = path.dirname(localPath)
    await fs.promises.mkdir(dir, { recursive: true })
    
    // Sauvegarder le fichier
    await fs.promises.writeFile(localPath, assetData.buffer)
    
    // Stocker le mapping
    this.allAssets.set(url, localPath)
    
    return localPath
  }

  /**
   * Récupère le contenu HTML d'une page
   */
  private async fetchPage(url: string): Promise<string | null> {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible SiteArchiver/1.0)',
        },
      })

      if (!response.ok) {
        console.warn(`⚠️  Status ${response.status} pour ${url}`)
        return null
      }

      const contentType = response.headers.get('content-type') || ''
      // Accepter HTML ou contenu texte
      if (!contentType.includes('text/html') && !contentType.includes('text/plain')) {
        return null
      }

      return await response.text()
    } catch (error) {
      console.warn(`⚠️  Erreur lors du fetch de ${url}:`, error instanceof Error ? error.message : error)
      return null
    }
  }

  /**
   * Extrait tous les assets d'un contenu HTML
   */
  private extractAssets(html: string, baseUrl: URL): AssetInfo[] {
    const parsedHTML = parse(html)
    const assets: AssetInfo[] = []
    const seenUrls = new Set<string>()

    // Images: <img src>, <source src>, <meta property="og:image">
    const selectors = [
      'img[src]',
      'source[src]',
      'video[src]',
      'video poster',
      'audio[src]',
      'link[rel="stylesheet"]',
      'script[src]',
      'link[rel="preload"][as="font"]',
      'link[rel="preload"][as="style"]',
      'link[rel="preload"][as="script"]',
      'link[rel="icon"]',
      'link[rel="apple-touch-icon"]',
      'meta[property="og:image"]',
      'meta[name="twitter:image"]',
      'source[srcset]',
    ]

    for (const selector of selectors) {
      const elements = parsedHTML.querySelectorAll(selector)
      for (const element of elements) {
        let href = element.getAttribute('src') || 
                   element.getAttribute('poster') || 
                   element.getAttribute('href') || 
                   element.getAttribute('content') ||
                   element.getAttribute('srcset') ||
                   ''
        
        // Gérer srcset (prendre la première URL)
        if (element.getAttribute('srcset') && href) {
          const parts = href.split(',')
          if (parts.length > 0) {
            const firstPart = parts[0]
            if (firstPart) {
              const urlParts = firstPart.trim().split(' ')
              href = urlParts[0] || ''
            }
          }
        }

        if (href) {
          const normalized = this.normalizeUrl(href, baseUrl)
          if (normalized && !seenUrls.has(normalized)) {
            seenUrls.add(normalized)
            const assetType = this.getAssetType(normalized, null)
            assets.push({
              url: normalized,
              type: assetType,
            })
          }
        }
      }
    }

    // Extraire les fonts depuis le CSS inline (@font-face)
    const styleTags = parsedHTML.querySelectorAll('style')
    for (const style of styleTags) {
      const cssContent = style.textContent
      if (cssContent) {
        const fontMatches = cssContent.matchAll(/url\(['"]?([^'")\s]+)['"]?\)/g)
        for (const match of fontMatches) {
          const fontUrl = match[1]
          if (fontUrl && (fontUrl.includes('fonts') || /\.(woff|woff2|ttf|otf|eot)/i.test(fontUrl))) {
            const normalized = this.normalizeUrl(fontUrl, baseUrl)
            if (normalized && !seenUrls.has(normalized)) {
              seenUrls.add(normalized)
              assets.push({
                url: normalized,
                type: 'font',
              })
            }
          }
        }
      }
    }

    return assets
  }

  /**
   * Réécrit les URLs dans le HTML pour pointer vers les assets locaux
   */
  private rewriteHtml(html: string, assets: AssetInfo[], pageUrl: string, baseUrl: URL): string {
    let rewrittenHtml = html

    for (const asset of assets) {
      if (asset.localPath) {
        // Calculer le chemin relatif depuis la page courante vers l'asset
        const pagePath = this.urlToLocalPath(pageUrl, baseUrl)
        const pageDir = path.dirname(pagePath)
        const relativePath = path.relative(pageDir, asset.localPath)
        
        // Remplacer l'URL par le chemin relatif
        const escapedUrl = asset.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        
        // Remplacer dans différents contextes HTML
        rewrittenHtml = rewrittenHtml.replace(
          new RegExp(`(["'])${escapedUrl}["']`, 'g'),
          `$1${relativePath}$1`
        )
        
        // Gérer les URLs sans quotes (plus rare mais possible)
        rewrittenHtml = rewrittenHtml.replace(
          new RegExp(`=\\s*${escapedUrl}(?=["'\\s>])`, 'g'),
          `=${relativePath}`
        )
      }
    }

    return rewrittenHtml
  }

  /**
   * Archive une page unique avec tous ses assets
   */
  private async archivePage(url: string): Promise<ArchivedPage | null> {
    if (this.visitedPages.has(url)) {
      return null
    }

    this.visitedPages.add(url)
    console.info(`📄 Archivage de: ${url}`)

    const html = await this.fetchPage(url)
    if (!html) {
      return null
    }

    const baseUrl = new URL(url)
    const assets = this.extractAssets(html, baseUrl)

    // Télécharger tous les assets
    for (const asset of assets) {
      const localPath = await this.saveAsset(asset.url, url)
      if (localPath) {
        asset.localPath = localPath
      }
    }

    // Réécrire le HTML avec les chemins locaux
    const rewrittenHtml = this.rewriteHtml(html, assets, url, baseUrl)

    // Sauvegarder la page HTML
    const pagePath = this.urlToLocalPath(url, baseUrl)
    const dir = path.dirname(pagePath)
    await fs.promises.mkdir(dir, { recursive: true })
    await fs.promises.writeFile(pagePath, rewrittenHtml)

    const archivedPage: ArchivedPage = {
      url,
      htmlContent: rewrittenHtml,
      assets,
      archivedAt: new Date(),
    }

    this.pages.push(archivedPage)

    return archivedPage
  }

  /**
   * Archive toutes les pages à partir d'une liste de liens
   */
  async archiveLinks(links: string[], concurrency: number = 5): Promise<ArchiveResult> {
    console.info(`\n🗄️  Début de l'archivage de ${links.length} pages\n`)

    const startTime = Date.now()

    // Créer le répertoire de sortie
    await fs.promises.mkdir(this.outputDir, { recursive: true })

    // Traiter les pages avec concurrence limitée
    const queue = [...links]
    const processing = new Set<Promise<void>>()

    while (queue.length > 0 || processing.size > 0) {
      // Remplir jusqu'à la limite de concurrence
      while (processing.size < concurrency && queue.length > 0) {
        const url = queue.shift()!
        const promise = this.archivePage(url).then(() => {
          processing.delete(promise)
        })
        processing.add(promise)
      }

      // Attendre qu'une tâche se termine
      if (processing.size > 0) {
        await Promise.race(processing)
      }
    }

    const endTime = Date.now()
    const duration = ((endTime - startTime) / 1000).toFixed(2)

    const firstLink = links[0] || ''
    const result: ArchiveResult = {
      domain: firstLink ? new URL(firstLink).hostname : 'unknown',
      totalPages: this.pages.length,
      totalAssets: this.allAssets.size,
      outputDir: this.outputDir,
      pages: this.pages,
    }

    console.info(`\n✅ Archivage terminé en ${duration}s`)
    console.info(`📊 Total pages archivées: ${this.pages.length}`)
    console.info(`📦 Total assets téléchargés: ${this.allAssets.size}`)
    console.info(`💾 Site archivé dans: ${this.outputDir}`)

    // Sauvegarder un manifeste JSON
    const manifestPath = path.join(this.outputDir, 'archive_manifest.json')
    await fs.promises.writeFile(manifestPath, JSON.stringify({
      ...result,
      pages: result.pages.map(p => ({
        url: p.url,
        assets: p.assets.length,
        archivedAt: p.archivedAt,
      })),
    }, null, 2))

    return result
  }

  /**
   * Archive un site à partir d'un résultat de crawl (sitemap JSON)
   */
  async archiveFromSitemap(sitemapPath: string): Promise<ArchiveResult> {
    console.info(`📖 Lecture du sitemap: ${sitemapPath}`)
    
    const sitemapContent = await fs.promises.readFile(sitemapPath, 'utf-8')
    const sitemap = JSON.parse(sitemapContent)
    
    if (!sitemap.allLinks || !Array.isArray(sitemap.allLinks)) {
      throw new Error('Le sitemap doit contenir un tableau "allLinks"')
    }

    // Ajouter l'URL racine si elle n'est pas dans allLinks
    const rootUrl = sitemap.tree?.url
    if (rootUrl && !sitemap.allLinks.includes(rootUrl)) {
      sitemap.allLinks.unshift(rootUrl)
    }

    return this.archiveLinks(sitemap.allLinks)
  }
}
