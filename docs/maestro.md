# Maestro

O Maestro é o papel do agente principal do Codex no Antaroth Hub. O [AGENTS.md](../AGENTS.md) define a ordem de decisão e as proteções válidas em toda tarefa. A [skill antaroth-maestro](../.agents/skills/antaroth-maestro/SKILL.md) detalha o fluxo para investigações, implementação e revisão que exigem coordenação. O Kit guarda o conhecimento por domínio.

## Abrir uma sessão

1. Abra o checkout do Antaroth Hub no Codex desktop ou inicie o CLI na raiz do projeto. Use `codex -C /caminho/do/antaroth-hub` para abrir outro diretório.
2. Após revisar a configuração e o [hook do repositório](../.codex/hooks.json), marque o projeto como confiável no Codex. Para ativar o hook, revise-o pelo comando `/hooks` no CLI ou em **Settings → Hooks** no desktop. Abra uma nova sessão ao trocar de branch ou alterar as instruções, os agentes ou a configuração.
3. Preserve as entradas locais já existentes em `.codex/config.toml`. Em outro checkout, inclua a configuração abaixo para aplicar o limite nativo. Ela fica no arquivo local porque este checkout já usa o mesmo arquivo para o conector Supabase somente leitura.

   ```toml
   [agents]
   max_concurrent_threads_per_session = 3
   ```

4. Descreva o objetivo e as restrições. Para acionar o fluxo explicitamente, selecione a skill no Codex ou escreva `Use $antaroth-maestro para …`. Em pedidos naturais, o Codex usa o catálogo para selecionar o domínio conforme a tarefa.

## Escolher especialistas

| Agente | Quando convocar | Evidência esperada |
| --- | --- | --- |
| [Archivist](../.codex/agents/archivist.toml) | Pesquisa independente sobre regras, fontes técnicas ou documentos autorizados da campanha | Documento e localização, regras confirmadas, hipóteses e lacunas |
| [Artisan](../.codex/agents/artisan.toml) | Direção artística, UX, frontend, SVG, animação ou identidade visual | Decisões visuais e verificações de desktop, mobile, acessibilidade e desempenho |
| [Architect](../.codex/agents/architect.toml) | Arquitetura ou implementação com escopo próprio em HTML, CSS e JavaScript | Pontos de entrada, justificativa e testes das mudanças |
| [Guardian](../.codex/agents/guardian.toml) | Supabase, IndexedDB, autenticação, sincronização, histórico, backups ou permissões | Fluxos afetados, riscos aos dados, evidências e limites da revisão somente leitura |
| [Inspector](../.codex/agents/inspector.toml) | Revisão independente de uma mudança, regressão, cálculo ou fluxo de uso | Evidências reproduzíveis, resultados e lacunas |

O Maestro define o mandato e integra o resultado. Archivist, Guardian e Inspector recebem tarefas em leitura. Para aplicar somente leitura como permissão efetiva, inicie a sessão principal nesse modo, pois os agentes herdam o sandbox da sessão.

## Exemplos de uso

- **Consulta direta.** “Qual comando o README indica para iniciar o servidor?” Basta consultar a fonte. A resposta independe de delegação ou de carregar o Kit.
- **Mudança focada.** “O teclado virtual encobre um campo da Nyara.” A skill mobile fornece os pontos de entrada e cenários. O Maestro escolhe a ferramenta para confirmar o comportamento.
- **Mudança com risco a dados.** “Revise uma troca de formato dos backups que também simplifica a tela.” A skill de dados orienta compatibilidade e recuperação primeiro. Design e qualidade entram quando a tarefa também exigir direção visual ou segunda avaliação.
- **Revisão independente.** “Confira este diff contra o pedido original e valide as regressões relevantes.” O Maestro pode convocar o Inspector e acionar outra especialidade se houver uma frente independente.

O catálogo disponível depende do cliente e da sessão. Use as skills externas que contribuírem para a evidência necessária, como Playwright para navegador ou Superpowers para planejamento e revisão. Se uma ferramenta estiver indisponível, reúna evidência equivalente quando possível e informe o que ficou sem verificação.

## Conferir em uma sessão descartável

Experimente uma consulta com uma fonte local direta. O resultado esperado é uma resposta com a referência e nenhuma delegação. Depois, peça duas frentes com objetivos diferentes, uma para apurar uma informação e outra para conferir um resumo fictício contra a fonte. Acompanhe os agentes na interface do Codex ou em `/agent` no CLI quando disponível e confira as evidências que cada um devolve.

Na versão `0.173.0-alpha.4.1`, uma sessão de teste com `codex exec --ephemeral` apresentou falha ao carregar o contexto do agente filho. Para diagnosticar delegação nessa versão, prefira uma sessão normal.

## Testar e entender as proteções

Execute o teste local com Python 3, a partir da raiz do checkout.

```sh
python3 .codex/hooks/test_maestro_guard.py
```

O teste envia apenas JSON simulado à rotina do hook. O hook usa o evento `PreToolUse` para recusar formas diretas de comandos protegidos e operações conhecidas dos conectores Supabase, GitHub e Vercel. O hook recusa `git reset` e outras ações diretas previstas mesmo quando a conversa contém autorização. Encaminhe operações oficiais autorizadas ao operador responsável pelo ambiente. O bloqueio de SQL pelo conector inclui consultas porque uma chamada genérica também permite comandos de escrita. Prefira métodos de inspeção próprios, como listagem de tabelas e migrações.

As permissões do Codex e do banco continuam sendo a proteção efetiva. O hook depende de confiança local, Python 3 e um evento de ferramenta interceptado pelo Codex. Só reconhece as formas de comando e os nomes de conectores previstos. Scripts, aliases, outros clientes e chamadas indiretas podem ficar fora dessa cobertura. A regra de autorização do [AGENTS.md](../AGENTS.md) se aplica a todas as ferramentas. Use origens, perfis, dados e serviços descartáveis em validações.

### Diagnóstico no aplicativo gráfico

Abra o checkout como projeto Codex **Local** e inicie uma nova sessão com o checkout como diretório de trabalho. Confira o diretório da sessão e revise o hook em **Settings → Hooks** ou em `/hooks` no CLI. O Codex carrega hooks do projeto a partir do diretório da sessão. Passar `workdir` para um comando muda onde ele executa. A escolha dos hooks continua vinculada à sessão.

Em 4 de dezembro de 2026, com o binário `0.173.0-alpha.4.1`, a mesma sonda inofensiva em modo de código foi recusada pelo Maestro quando a sessão começou no repositório descartável. Quando a sessão começou fora dele, a sonda chegou ao Git mesmo com `workdir` dentro do repositório de teste. O chat gráfico que motivou o diagnóstico ainda tinha o diretório antigo registrado como diretório da sessão. Esse resultado identifica uma diferença de escopo. A cobertura também depende do caminho de execução. O App Server aceita `command/exec` fora de um turno e essa rota executou a sonda sob o sandbox, sem recusa do hook do projeto. Um item **Enabled** e **Trusted** no catálogo indica descoberta e confiança. Confirme a interceptação numa sessão equivalente com uma sonda sem efeitos em um checkout descartável.

**Pendência do cadastro legado do Desktop.** A raiz correta foi gravada no App Server, e a sessão retomada carregou o `AGENTS.md` e bloqueou a sonda. O cadastro legado do Desktop ainda guardava a raiz anterior. A inicialização de um chat novo após reiniciar o aplicativo continua pendente de verificação. Antes de trabalhar em cada conversa nova, confira com `pwd -P` sem passar `workdir` e com `git branch --show-current`. Compare com o checkout e a branch esperados, confirme o carregamento do `AGENTS.md` e verifique o hook com uma sonda inofensiva.

Se o aplicativo ainda deixar a sonda passar em uma sessão local corretamente aberta, mantenha o hook e use permissões efetivas. Para inspeção, use sandbox somente leitura com aprovações desativadas. Para edição, use um checkout descartável com escrita limitada, sem acesso à rede nem conectores com escrita. Mantenha remotos, credenciais de publicação e dados privados fora da cópia de teste. O sandbox de comandos e as permissões dos conectores são distintos. A autorização no Supabase continua no servidor, com RLS e credenciais de privilégio mínimo.

- [Ambientes locais e worktrees](https://learn.chatgpt.com/docs/environments/modes)
- [Aprovações e segurança](https://learn.chatgpt.com/docs/agent-approvals-security)
- [Execução de comandos no App Server](https://learn.chatgpt.com/docs/app-server#command-execution)
- [Agentes personalizados e subagentes](https://learn.chatgpt.com/docs/agent-configuration/subagents)
- [Skills](https://learn.chatgpt.com/docs/build-skills)
- [Configuração do projeto](https://learn.chatgpt.com/docs/config-file/config-basic)
- [Hooks e confiança](https://learn.chatgpt.com/docs/hooks)
