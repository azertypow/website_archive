import { parse } from "node-html-parser";

interface SiteNode {
  url: string;
  children: SiteNode[];
  visited?: boolean;
}

interface CrawlResult {
  domain: string;
  tree: SiteNode;
  allLinks: string[];
  totalPages: number;
}

class SiteCrawler {
  private visited = new Set<string>();
  private allLinks: string[] = [];
  private domain: string;
  private baseUrl: URL;

  constructor(domain: string) {
    this.domain = domain;
    // Ensure the domain has a protocol
    const urlWithProtocol = domain.startsWith("http") ? domain : `https://${domain}`;
    this.baseUrl = new URL(urlWithProtocol);
  }

  /**
   * Normalise une URL pour qu'elle soit absolue
   */
  private normalizeUrl(href: string, baseUrl: URL): string | null {
    try {
      // Ignorer les ancres, emails, tel, javascript, etc.
      if (
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        href.startsWith("javascript:") ||
        href.startsWith("//") // URL protocol-relative
      ) {
        return null;
      }

      const absoluteUrl = new URL(href, baseUrl);
      
      // Ne garder que les URLs du même domaine
      if (absoluteUrl.hostname !== this.baseUrl.hostname) {
        return null;
      }

      // Supprimer le hash de l'URL
      absoluteUrl.hash = "";
      
      return absoluteUrl.href;
    } catch {
      return null;
    }
  }

  /**
   * Récupère le contenu HTML d'une page
   */
  private async fetchPage(url: string): Promise<string | null> {
    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; SiteCrawler/1.0)",
        },
      });

      if (!response.ok) {
        console.warn(`⚠️  Status ${response.status} pour ${url}`);
        return null;
      }

      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("text/html")) {
        return null;
      }

      return await response.text();
    } catch (error) {
      console.warn(`⚠️  Erreur lors du fetch de ${url}:`, error instanceof Error ? error.message : error);
      return null;
    }
  }

  /**
   * Extrait tous les liens d'un contenu HTML
   */
  private extractLinks(html: string, currentUrl: URL): string[] {
    const root = parse(html);
    const links: string[] = [];

    const anchorTags = root.querySelectorAll("a[href]");
    for (const anchor of anchorTags) {
      const href = anchor.getAttribute("href");
      if (href) {
        const normalized = this.normalizeUrl(href, currentUrl);
        if (normalized && !links.includes(normalized)) {
          links.push(normalized);
        }
      }
    }

    return links;
  }

  /**
   * Fonction récursive pour construire l'arborescence
   */
  private async buildTree(
    url: string,
    depth: number = 0,
    maxDepth: number = 10
  ): Promise<SiteNode | null> {
    // Éviter les boucles infinies
    if (this.visited.has(url)) {
      return null;
    }

    // Limite de profondeur
    if (depth > maxDepth) {
      return null;
    }

    this.visited.add(url);
    console.log(`${"  ".repeat(depth)}📄 ${url}`);

    const html = await this.fetchPage(url);
    if (!html) {
      return {
        url,
        children: [],
      };
    }

    const currentUrl = new URL(url);
    const links = this.extractLinks(html, currentUrl);
    
    // Ajouter les liens à la liste globale
    for (const link of links) {
      if (!this.allLinks.includes(link)) {
        this.allLinks.push(link);
      }
    }

    // Construire les enfants récursivement
    const children: SiteNode[] = [];
    for (const link of links) {
      if (!this.visited.has(link)) {
        const childNode = await this.buildTree(link, depth + 1, maxDepth);
        if (childNode) {
          children.push(childNode);
        }
      }
    }

    return {
      url,
      children,
    };
  }

  /**
   * Lance le crawl et retourne l'arborescence complète
   */
  async crawl(maxDepth: number = 10): Promise<CrawlResult> {
    console.log(`\n🚀 Début du crawl de ${this.baseUrl.hostname}\n`);
    
    const startTime = Date.now();
    
    const tree = await this.buildTree(this.baseUrl.href, 0, maxDepth);
    
    const endTime = Date.now();
    const duration = ((endTime - startTime) / 1000).toFixed(2);

    console.log(`\n✅ Crawl terminé en ${duration}s`);
    console.log(`📊 Total pages visitées: ${this.visited.size}`);
    console.log(`🔗 Total liens trouvés: ${this.allLinks.length}`);

    return {
      domain: this.baseUrl.hostname,
      tree: tree || { url: this.baseUrl.href, children: [] },
      allLinks: this.allLinks,
      totalPages: this.visited.size,
    };
  }
}

// --- Point d'entrée principal ---
async function main() {
  const args = Bun.argv.slice(2);
  
  if (args.length === 0) {
    console.log("Usage: bun run index.ts <domaine> [profondeur_max]");
    console.log("Exemple: bun run index.ts example.com 5");
    process.exit(1);
  }

  const domain = args[0];
  const maxDepth = parseInt(args[1]) || 10;

  const crawler = new SiteCrawler(domain);
  const result = await crawler.crawl(maxDepth);

  // Sauvegarder le résultat dans un fichier JSON
  const outputFile = `sitemap_${result.domain.replace(/\./g, "_")}.json`;
  
  await Bun.write(outputFile, JSON.stringify(result, null, 2));
  
  console.log(`\n💾 Arborescence sauvegardée dans: ${outputFile}`);
}

main().catch(console.error);
