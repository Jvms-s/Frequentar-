# Como rodar o Frequentar (passo a passo)

## 1. Instalar o Node.js (uma vez só)
Baixe a versão **LTS** em https://nodejs.org e instale (Next, Next, Finish).
Precisa ser a versão 22.5 ou mais nova.

## 2. Abrir o projeto no VS Code
VS Code > File > Open Folder > escolha a pasta `frequentar-web`.

## 3. Abrir o terminal
No VS Code aperte `Ctrl + '` (ou menu Terminal > New Terminal).

## 4. Instalar e rodar
```
npm install
npm start
```
Vai aparecer: `Servidor rodando na porta 3000`.

## 5. Abrir no navegador
http://localhost:3000

## Logins de demonstração
| Perfil | E-mail | Senha |
|---|---|---|
| Administrador | admin@escola.com | admin123 |
| Professor | professor@escola.com | prof123 |
| Aluno | aluno@escola.com | aluno123 |

## Observações
- O banco de dados é um arquivo (`data/frequentar.db`), criado sozinho na primeira vez.
  Para "zerar" tudo, pare o servidor (Ctrl + C), apague a pasta `data` e rode `npm start` de novo.
- O aviso "ExperimentalWarning: SQLite" é normal, pode ignorar.
- Para parar o servidor: `Ctrl + C` no terminal.
