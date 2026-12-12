# Frontend Oper1one

Aplicação multipágina estática servida pelo Express. A estrutura e os limites de arquitetura atuais, juntamente com o plano de migração gradual, estão documentados em [ARCHITECTURE.md](./ARCHITECTURE.md).

## Desenvolvimento

```powershell
cd frontend
npm install
npm run dev
```

O servidor usa a porta `10000` por padrão (ou a variável `PORT`). Defina `BACKEND_URL` no ambiente para ligar as páginas ao backend.

## Verificação

`npm run build` valida a sintaxe JavaScript e a existência das páginas registadas nos módulos. O servidor e as páginas HTML continuam a ser servidos diretamente, sem bundler.
