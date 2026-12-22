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
