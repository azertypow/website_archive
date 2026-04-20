import { SiteArchiver } from "./archiver.js"

// --- Point d'entrée principal ---
async function main() {
  const args = process.argv.slice(2)

  if (args.length === 0) {
    console.info("Usage: npx ts-node archive.ts <sitemap.json> [output_dir]")
    console.info("Exemple: npx ts-node archive.ts sitemap_www_example_com.json ./mon_archive")
    process.exit(1)
  }

  const sitemapPath = args[0] || ''
  const outputDir = args[1] || './archived_site'

  if (!sitemapPath) {
    console.error("❌ Le chemin du sitemap est requis")
    process.exit(1)
  }

  const archiver = new SiteArchiver(outputDir)
  
  try {
    await archiver.archiveFromSitemap(sitemapPath)
  } catch (error) {
    console.error("❌ Erreur lors de l'archivage:", error instanceof Error ? error.message : error)
    process.exit(1)
  }
}

main().catch(console.error)
