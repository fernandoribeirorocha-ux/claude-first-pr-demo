# Divã Psicanalítico para computador

Aplicativo de desktop (Electron) com dois modos:

- **Divã completo**: abre o app publicado no Claude dentro de uma janela própria, com IA pela conta Claude do usuário. Precisa de internet. O login fica guardado.
- **Modo offline**: a demonstração embutida (`app/offline/diva-offline.html`), com os exemplos prontos e a IA desligada. Funciona sem internet, inclusive a cena 3D (`app/vendor/three.min.js`, licença MIT).

## Usar no Windows

1. Descompacte `Diva-Psicanalitico-Windows.zip` numa pasta (por exemplo, Documentos).
2. Abra `Diva Psicanalitico.exe`.
3. Na primeira vez, o Windows pode mostrar "O Windows protegeu o computador", porque o app não tem assinatura digital paga. Clique em **Mais informações** e depois em **Executar assim mesmo**.
4. Para fixar: clique com o botão direito no ícone da barra de tarefas e escolha **Fixar na barra de tarefas**.

## Usar no Mac

1. Descubra o chip: menu Apple > Sobre Este Mac. "Apple M1, M2, M3..." usa `Diva-Psicanalitico-Mac-Apple-M.zip`; "Intel" usa `Diva-Psicanalitico-Mac-Intel.zip`.
2. Abra o zip (dois cliques) e arraste `Diva Psicanalitico.app` para a pasta Aplicativos.
3. Como o app não tem assinatura da Apple, libere uma vez no Terminal (Aplicativos > Utilitários > Terminal):
   `xattr -cr "/Applications/Diva Psicanalitico.app" && codesign --force --deep --sign - "/Applications/Diva Psicanalitico.app"`
4. Abra o app pela pasta Aplicativos ou pelo Launchpad.

## Assinar para Mac (instalação sem Terminal)

Com a conta do Apple Developer Program, o app pode ser assinado e notarizado pela Apple. Assim ele abre com dois cliques, sem o passo no Terminal.

1. No Mac, instale as ferramentas de linha de comando da Apple: `xcode-select --install`.
2. Em developer.apple.com, vá em Certificates e crie um certificado **Developer ID Application**. Baixe-o e dê dois cliques para instalá-lo no Acesso às Chaves.
3. Em appleid.apple.com, crie uma **senha de app** para a notarização.
4. Anote o seu **Team ID** (developer.apple.com, em Membership).
5. Na pasta `diva-desktop`, rode `npm install`, defina `APPLE_ID`, `APPLE_APP_PASSWORD` e `APPLE_TEAM_ID` no Terminal e rode `npm run assinar:mac`.

O script gera as versões Apple M e Intel já assinadas e notarizadas em `dist/`. As credenciais ficam só no Terminal.

## Gerar de novo

```
npm install
npm start            # abre o app para testar
npm run pack:win     # gera dist/Diva Psicanalitico-win32-x64
npm run pack:mac     # gera as versões para Mac, Apple M e Intel (sem assinatura da Apple)
```

Para atualizar o modo offline, salve a versão nova da demonstração em `app/offline/diva-offline.html` e troque o endereço do three.js por `../vendor/three.min.js`.

## Limites conhecidos

- O login pelo Google pode ser recusado dentro de aplicativos; o login por e-mail funciona.
- O ditado por voz do navegador não funciona dentro do Electron; o ditado do Windows (Windows + H) funciona.
- As vozes "naturais" do Microsoft Edge não existem no Electron; a leitura em voz alta usa as vozes instaladas no Windows.

## Voz no Mac

No modo offline, o app de Mac lê em voz alta com as vozes do próprio macOS, pelo comando `say`. Assim ele alcança as vozes Premium, que soam bem mais naturais. Para baixar a melhor voz em português: Ajustes do Sistema > Acessibilidade > Conteúdo Falado (no macOS mais novo, Leitura e Fala) > Voz do Sistema > Gerenciar Vozes > Português (Brasil) > Luciana (Premium). Depois feche e abra o Divã. Sem a voz Premium, o app usa a Luciana comum e mostra essa dica no player.

Nomes de autores e termos em inglês (Winnicott, Klein, setting, holding etc.) recebem uma grafia fonética só na hora da leitura, para a voz não os pronunciar como palavras em português.
