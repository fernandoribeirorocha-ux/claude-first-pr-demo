// Gera, assina e notariza o Divã para Mac. Roda só num Mac, com a conta de desenvolvedor da Apple.
// Uso (no Terminal, dentro da pasta diva-desktop):
//   export APPLE_ID="seu-id-apple"                 # o e-mail da conta de desenvolvedor
//   export APPLE_APP_PASSWORD="xxxx-xxxx-xxxx-xxxx"  # senha de app criada em appleid.apple.com
//   export APPLE_TEAM_ID="ABCDE12345"               # Team ID, em developer.apple.com > Membership
//   npm run assinar:mac
// As credenciais ficam só no seu Terminal; não são gravadas em nenhum arquivo.
const { packager } = require("@electron/packager");
const path = require("path");

const faltam = ["APPLE_ID", "APPLE_APP_PASSWORD", "APPLE_TEAM_ID"].filter((v) => !process.env[v]);
if (process.platform !== "darwin") { console.error("A assinatura da Apple só roda num Mac."); process.exit(1); }
if (faltam.length) { console.error("Faltam as variáveis: " + faltam.join(", ") + ". Veja as instruções no topo deste arquivo."); process.exit(1); }

const entitlements = path.join(__dirname, "..", "build", "entitlements.mac.plist");
(async () => {
  for (const arch of ["arm64", "x64"]) {
    console.log(`Gerando e assinando a versão ${arch === "arm64" ? "Apple M" : "Intel"}... (a notarização leva de 2 a 15 minutos)`);
    const [saida] = await packager({
      dir: path.join(__dirname, ".."), name: "Diva Psicanalitico", platform: "darwin", arch,
      out: path.join(__dirname, "..", "dist"), overwrite: true, asar: true,
      icon: path.join(__dirname, "..", "build", "icone.icns"),
      appBundleId: "br.com.divapsicanalitico.app", appCopyright: "Fernando Ribeiro Rocha",
      ignore: [/^\/dist/, /^\/build/, /^\/test/, /^\/scripts/, /^\/conteudo/],
      osxSign: { optionsForFile: () => ({ hardenedRuntime: true, entitlements }) },
      osxNotarize: { appleId: process.env.APPLE_ID, appleIdPassword: process.env.APPLE_APP_PASSWORD, teamId: process.env.APPLE_TEAM_ID },
    });
    console.log("Pronto, assinado e notarizado: " + saida);
  }
  console.log("\nPara distribuir: clique com o botão direito em cada \"Diva Psicanalitico.app\" e escolha Comprimir.");
})().catch((e) => { console.error("Falhou: " + e.message); process.exit(1); });
