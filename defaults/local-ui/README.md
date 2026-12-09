# Vagrant Hub Studio

Interface local para criar boxes a partir dos perfis do Bento. O Studio lê o checkout Bento atual, chama o script de build existente e mostra a saída do Packer enquanto a imagem é criada.

## Requisitos

- Node.js 20 ou superior para servir a interface local.
- PowerShell 7 (`pwsh`) para executar a automação de build em Windows, Linux ou macOS.
- Packer 1.14.0 ou superior e o hypervisor escolhido.
- Vagrant é recomendado para testar a box gerada.
- `rclone` configurado com remote `onedrive` apenas se for publicar a box.

O checkout oficial do Bento deve estar em `defaults/bento`. Para usar outro checkout, defina `BENTO_PATH` antes de iniciar o servidor.

## Iniciar

Na raiz do repositório:

```powershell
node .\defaults\local-ui\server.mjs
```

Ou, em qualquer sistema com PowerShell 7:

```powershell
pwsh ./defaults/local-ui/start.ps1
```

Abra `http://127.0.0.1:4179`. O servidor aceita apenas conexões loopback e não expõe uma API de build na rede local. Use `VAGRANT_HUB_PORT` para trocar a porta, `PWSH_PATH` para indicar o executável do PowerShell ou `BENTO_PATH` para indicar o checkout Bento.

## Usar

1. Filtre por distribuição e arquitetura, expanda a distro e selecione uma versão.
2. Marque um ou mais providers detectados neste host e suportados pelo perfil.
3. Opcionalmente marque a publicação no OneDrive. O remote `onedrive` precisa estar autenticado no rclone.
4. Inicie o build e acompanhe os logs. O Vagrant Hub mantém a execução limitada a um build por vez porque os diretórios de saída do Bento são compartilhados.

Os artefatos são movidos para `boxes/<sistema>/<versão>/<provider>/`; o script gera um `Vagrantfile` para testar a box localmente. A publicação opcional também gera metadados e substitui o exemplo local pela URL pública, usando `publish-onedrive.ps1`.

O Studio oferece os seis builders do Bento: VirtualBox, VMware Workstation/Fusion, Parallels Desktop Pro, UTM, QEMU e Hyper-V. Parallels e UTM precisam de macOS; Hyper-V precisa de Windows. QEMU e Hyper-V são experimentais no Bento. A compatibilidade também depende do perfil, da arquitetura e das ferramentas instaladas.

## Segurança local

O servidor escuta somente em `127.0.0.1`, não habilita CORS e não publica as credenciais do rclone. O build usa o usuário, o checkout do Bento e a configuração de ferramentas da sessão local.
