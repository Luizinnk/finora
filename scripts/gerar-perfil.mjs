// Gera public/FINORA.mobileconfig: um perfil da Apple com um "Web Clip" que põe o ícone do
// FINORA na tela de início do iPhone/iPad e abre em tela cheia, como um app.
// O perfil não instala código nem dá controle do aparelho: só cria o atalho.
// Rode com: npm run perfil
import { readFileSync, writeFileSync } from 'node:fs'

const URL_APP = 'https://luizinnk.github.io/finora/'
const icon = readFileSync(new URL('../public/apple-touch-icon.png', import.meta.url)).toString('base64').replace(/.{1,68}/g, '\t\t\t$&\n')

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>PayloadContent</key>
	<array>
		<dict>
			<key>FullScreen</key>
			<true/>
			<key>Icon</key>
			<data>
${icon}			</data>
			<key>IgnoreManifestScope</key>
			<false/>
			<key>IsRemovable</key>
			<true/>
			<key>Label</key>
			<string>FINORA</string>
			<key>PayloadDescription</key>
			<string>Atalho do FINORA na tela de início.</string>
			<key>PayloadDisplayName</key>
			<string>FINORA (atalho)</string>
			<key>PayloadIdentifier</key>
			<string>io.github.luizinnk.finora.webclip</string>
			<key>PayloadType</key>
			<string>com.apple.webClip.managed</string>
			<key>PayloadUUID</key>
			<string>544AA18A-26FC-4627-B50B-01F34CDC0D84</string>
			<key>PayloadVersion</key>
			<integer>1</integer>
			<key>Precomposed</key>
			<true/>
			<key>URL</key>
			<string>${URL_APP}</string>
		</dict>
	</array>
	<key>PayloadDescription</key>
	<string>Coloca o FINORA na tela de início, abrindo em tela cheia como um app. Não instala nada além do atalho. Para remover: Ajustes › Geral › VPN e Gerenciamento de Dispositivos › FINORA › Remover.</string>
	<key>PayloadDisplayName</key>
	<string>FINORA</string>
	<key>PayloadIdentifier</key>
	<string>io.github.luizinnk.finora</string>
	<key>PayloadOrganization</key>
	<string>FINORA</string>
	<key>PayloadRemovalDisallowed</key>
	<false/>
	<key>PayloadType</key>
	<string>Configuration</string>
	<key>PayloadUUID</key>
	<string>90C06103-FCED-4897-A8B3-C126CB1546D6</string>
	<key>PayloadVersion</key>
	<integer>1</integer>
</dict>
</plist>
`
writeFileSync(new URL('../public/FINORA.mobileconfig', import.meta.url), xml)
console.log('public/FINORA.mobileconfig gerado')
