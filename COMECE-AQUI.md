# Leitor — iniciar com um clique (Windows)

## O que o atalho faz

Execute `ABRIR-LEITOR.bat` na raiz do projeto. Ele:

1. Confere se você está na branch `main`.
2. Recusa atualizar se houver alterações rastreadas locais sem commit.
3. Busca e aplica somente atualizações fast-forward de `origin/main`.
4. Executa `pnpm install --frozen-lockfile` somente se `package.json` ou `pnpm-lock.yaml` tiver mudado.
5. Inicia o aplicativo desktop real com `pnpm tauri dev`.

O atalho não apaga livros, banco de dados, configurações nem arquivos do usuário. Ele não faz commit nem push.

## Pré-requisitos (uma única vez)

- Git para Windows
- Node.js 20 ou superior
- pnpm
- Rust (rustc e cargo), com o toolchain MSVC para Windows
- Microsoft C++ Build Tools / Visual Studio Build Tools (Desktop development with C++ e Windows SDK)

## Uso diário

1. Peça à IA no Google AI Studio para alterar o repositório e sincronize as mudanças com a branch `main`.
2. Feche qualquer instância de desenvolvimento antiga do Leitor.
3. Dê dois cliques em `ABRIR-LEITOR.bat`.
4. Aguarde o aplicativo abrir. Alterações React/Vite atualizam a interface automaticamente; mudanças em Rust ou dependências nativas podem exigir recompilação/reinicialização.
5. Para encerrar, feche o Leitor e depois pressione Ctrl+C na janela do inicializador ou feche essa janela.

## Segurança e limites

- O inicializador só faz fast-forward. Se a branch local divergir da remota, ele para em vez de sobrescrever commits.
- Se houver alterações locais rastreadas sem commit, ele para para protegê-las.
- Ele não faz push e não publica releases.
- O PDFium é preparado pelo script já configurado no projeto.
- Se a porta 1420 estiver ocupada por um Vite antigo desta mesma cópia do projeto, o script existente tenta liberá-la. Processos de outros programas não são encerrados.

## Se der erro

A janela permanece aberta e mostra a mensagem. Copie o erro completo para pedir ajuda. Não execute comandos de limpeza de banco de dados nem apague a pasta de dados do Leitor.
