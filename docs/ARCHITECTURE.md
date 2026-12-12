# Arquitetura frontend Oper1one

## Módulos migrados

As páginas de negócio agora pertencem a `src/modules/<domínio>`. Cada módulo tem um `manifest.js` como interface pública para identificação e rotas, páginas próprias, scripts de serviço, estilos extraídos e um limite local de erros.

```text
src/
├── app/
│   ├── router/module-routes.js
│   └── shell/module-error.html
├── core/                         # serviços transversais existentes
├── design-system/                # tokens e primitivas CSS nativas
├── modules/
│   ├── about/                    # página inicial e página Sobre
│   ├── admin/                    # administração
│   ├── auth/                     # login, registo e recuperação de senha
│   ├── feed/                     # feed e componentes do feed
│   └── users/                    # perfil, configurações e perfil público
├── shared/                       # contratos entre módulos
└── js/                           # compatibilidade e serviços transversais
```

Os módulos só incluem domínios que já tinham páginas no produto. Financeiro, compras, inventário, projetos, clientes, organizações e notificações ainda não têm páginas próprias nesta aplicação; não foram criados diretórios vazios para eles.

## Rotas e isolamento

`src/app/router/module-routes.js` agrega os manifests. `server.js` serve cada página pelo módulo dono e mantém as URLs já usadas (`/login`, `/perfil`, `/feed`, entre outras). URLs antigas em `/src/pages/*.html` e `/pages/*.html` são redirecionadas para as rotas amigáveis. Os templates do perfil público também residem em `modules/users` e continuam a ser renderizados pelo servidor.

Cada rota entrega um documento HTML independente. Uma falha ao localizar/servir uma página produz uma resposta de erro do módulo, e erros JavaScript não tratados são capturados pelo limite local da página. Uma página com falha, portanto, não interrompe o carregamento das outras páginas. A aplicação continua num único processo Express e numa única implantação; falhas do processo ou indisponibilidade do backend não são isoladas por esta arquitetura.

Os módulos podem comunicar por eventos documentados em `src/shared/contracts/module-events.js`; módulos não devem importar ficheiros internos de outros domínios. Os tokens de autenticação continuam partilhados intencionalmente pela sessão do utilizador.

## Limites atuais

- Os comportamentos de cada página são carregados apenas nessa página. Scripts transversais de autenticação, configuração de backend e header continuam em `src/js` para preservar os globais e integrações existentes.
- O feed não tinha um `feed.js` no repositório, apesar de a página o referenciar. Removi essa referência quebrada; os componentes HTML existentes foram movidos para o módulo, mas a lógica dinâmica do feed continua pendente.
- Há referências a páginas antigas que não existem no repositório (por exemplo, mentores e mentorias). Os manifests registam apenas páginas reais.
- A migração do Tailwind e a adoção integral dos componentes CSS continuam em curso; as páginas ainda carregam `src/css/output.css`.

## Verificação

`npm run build` valida a sintaxe dos scripts e a existência dos ficheiros de página registados nos manifests. Isso não substitui testes de navegador, de autorização ou de integração com o backend.
