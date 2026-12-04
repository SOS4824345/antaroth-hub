# Sincronização das fichas de Antaroth

Este documento descreve o contrato compartilhado pela sincronização das fichas de Eblis, Nyara e Lexo’h. Para procedimentos e pendências por personagem, consulte [Eblis](validacao-supabase-local.md#cadastrar-e-vincular-eblis-no-projeto-oficial), [Nyara](nyara-regras.md) e [Lexo’h](lexoh-regras.md), além do [ROADMAP](../ROADMAP.md).

## Infraestrutura existente

- `js/storage.js` abre o IndexedDB `antaroth-hub` na versão 3. Preserva `preferences`, `characterSheets`, `sheetDocuments`, `sheetHistory` e `sheetSafetyBackups`. As operações só são confirmadas após o commit.
- `js/sheets.js` usa revisão local, valida e normaliza snapshots, evita versões idênticas e mantém as 30 últimas versões. A restauração cria uma revisão. Importações e migrações guardam cópia preventiva. A revisão local só coordena abas na mesma origem e perfil.
- `js/sheet-autosave.js` agrupa edições em 450 ms. Em caso de falha, o rascunho fica na sessão até nova tentativa ou exportação. `js/sheet-format.js` define o JSON versionado compartilhado com o HTML autossuficiente. A ficha exportada opera separadamente e continua funcionando offline.
- O catálogo fornece seis identificadores permanentes. Eblis, Nyara e Lexo’h têm fichas individuais e usam a infraestrutura compartilhada com formatos próprios.

## Identidade e autorização

O administrador cria a conta do Eblis no Supabase Auth com o identificador sintético `eblis@antaroth.invalid` e a vincula pelo UUID. A roda abre a própria ficha, que pede somente a senha. A senha segue para o Supabase Auth no momento da entrada. A vinculação, a ativação e a revogação são administrativas. O esquema reserva uma linha por personagem, inicialmente sem acesso.

Desative novos cadastros e sessões anônimas no Supabase Auth. Use a criação administrativa com confirmação da conta no momento do cadastro. O frontend publica somente a URL do projeto, a chave publicável e o identificador sintético. As credenciais de sessão ficam no navegador, por projeto, com renovação coordenada entre abas. A senha fica fora desse armazenamento. A saída cancela chamadas em trânsito, remove a sessão local e tenta revogá-la no servidor. O jogador pode reabrir a ficha e retomar a fila quando a sessão continuar válida. [Login por senha](https://supabase.com/docs/guides/auth/passwords) · [Sessões do Auth](https://supabase.com/docs/guides/auth/sessions) · [Configuração do Auth](https://supabase.com/docs/guides/auth/general-configuration)

## Contrato de armazenamento remoto

| Objeto | Responsabilidade |
| --- | --- |
| `public.antaroth_sheets` | Uma ficha por personagem. Guarda conta autorizada, acesso, revisão remota, versão do formato e snapshot atual. Revisão zero indica que ainda não houve gravação. |
| `public.antaroth_sheet_versions` | Histórico com snapshot, revisão de base, ID da operação, motivo, autor e data. Restaurações criam novas revisões. Todas as versões remotas são mantidas, sem exclusão automática. |
| `public.antaroth_write_sheet` | Única rota de gravação do jogador. Recebe personagem, revisão remota esperada, UUID da operação, versão de formato, snapshot e motivo. |
| `antaroth_private.transfer_sheet` | Operação auditada para o administrador autorizado. Confirma o titular anterior e preserva a ficha e o histórico. |
| `antaroth_private.sheet_read_grants` | Concessões de leitura por conta e personagem. Mantenha as concessões da mestra vazias até autorização explícita. A edição é reservada ao titular. |

As tabelas usam RLS e concedem apenas leitura ao jogador sobre suas fichas ativas e o respectivo histórico. A RPC pública chama uma função privilegiada em `antaroth_private`, com caminho de busca fixo e papel interno sem login, sujeito às mesmas verificações de propriedade. Mantenha `antaroth_private` fora dos esquemas expostos pela Data API. A API do projeto precisa expor `public` para entregar a RPC e as leituras. [RLS no Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Funções do banco](https://supabase.com/docs/guides/database/functions) · [Permissões da Data API](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)

A gravação trava a linha do personagem, compara a revisão esperada e faz o `UPDATE` e o `INSERT` de versão na mesma transação. `saved` confirma a gravação. `replay` confirma uma operação anterior com o mesmo UUID e parâmetros e informa a revisão atual, que pode já ser posterior. `conflict` informa que a base mudou. Ao perder a resposta, repita o UUID com os mesmos dados. O histórico também preserva os recibos das operações.

O servidor recusa documentos inválidos e snapshots vazios ou equivalentes aos campos iniciais. Os validadores conferem o formato e os campos reconhecidos de cada ficha. Consulte as [migrações](../supabase/migrations/) de Eblis, Nyara e Lexo’h. Campos desconhecidos permanecem no documento, mas não contam como evidência suficiente de preenchimento. No exemplo de Eblis, PV zero como único valor registrado não habilita o envio. O cliente deve manter o limite existente de 256 KiB de JSON compacto. O banco aceita até 512 KiB de JSONB serializado para acomodar espaços adicionados pelo Postgres. Valide mudanças de formato com casos sintéticos representativos no ambiente descartável.

## Fila, edição offline e conflitos

1. A versão 3 acrescenta `syncWorkspaces`, `syncHistory` e `syncSafetyBackups`. O espaço de trabalho identifica a ficha por `[URL do projeto, UUID da conta, ID do personagem]` e guarda a fila, a revisão de base e a cópia usada para comparação. A revisão local protege a edição entre abas e a revisão remota protege a sincronização entre dispositivos.
2. Grave snapshot, histórico e fila em uma transação local. O envio ocorre depois do commit. Consolide edições automáticas ainda não enviadas. Uma operação em trânsito tem UUID e conteúdo imutáveis. Importe, restaure e migre como operações explícitas. A primeira preparação de um envio fixa a revisão esperada numa transação local. Se duas abas enviarem o mesmo item já preparado, a RPC devolve a mesma confirmação idempotente. Use a revisão confirmada da operação como base da próxima. Se um replay indicar que a revisão atual é posterior à confirmada, consulte a ficha antes de continuar. Quando o servidor rejeitar definitivamente o conteúdo, preserve o snapshot e deixe o jogador corrigir ou retirar o envio. Para reenviar dados corrigidos, gere outro UUID.
3. Tente sincronizar ao abrir ou retomar a aplicação, recuperar conectividade ou quando um temporizador em primeiro plano vencer. Use nova tentativa com atraso progressivo para falhas transitórias. Revalide a conta antes de drenar a fila. Busque a revisão remota ao retomar e periodicamente com a página aberta, inclusive quando não houver edições locais. Quando a integração está habilitada, um service worker prepara o cache versionado de arquivos públicos para reabertura offline. Ele opera no subdiretório do site e não armazena requisições autenticadas. Navegadores móveis podem suspender tarefas em segundo plano. O envio é retomado quando o aplicativo volta a rodar com rede e sessão válidas.
4. Com a fila vazia, o recebimento de snapshots válidos verifica novamente o estado do IndexedDB na transação de atualização. Se houver edições pendentes e a base remota mudar, preserve a cópia local, a remota e a base comum. A comparação mostra a base, a cópia local e a remota. O jogador pode adotar qualquer uma das duas cópias ou exportar os dados locais para conciliação manual. Envie a decisão contra a revisão remota visualizada. Um novo conflito exige nova comparação.
5. Mantenha as exportações JSON e HTML com o snapshot versionado já existente. Exporte o estado local mesmo sem rede. As exportações não contêm tokens, UUID de conta, fila ou configuração de rede. Uma importação mantém a prévia e a cópia preventiva existentes. Só entra na fila quando confirmada na ficha vinculada.

| Estado exibido | Condição |
| --- | --- |
| **Salvo na nuvem** | O servidor confirmou a revisão correspondente ao snapshot local mais recente, a confirmação foi persistida e não há alterações pendentes. |
| **Salvo neste dispositivo · aguardando sincronização** | O commit local foi concluído. Enquanto aguardam conexão, sessão ou resolução de conflito, os dados seguem disponíveis localmente. Em caso de conflito, exiba também a ação para comparar versões. |
| **Falha no salvamento** | A gravação local falhou ou a nuvem recusou definitivamente o envio. Diga qual etapa falhou, se há cópia local, e ofereça nova tentativa ou exportação do estado disponível. |

## Primeira sincronização de uma ficha existente

1. Após autenticar, confirme o vínculo e consulte a nuvem. Falha de rede, acesso negado e ausência de ficha autorizada não equivalem à revisão zero. Permita manter a ficha atual em modo local.
2. Se houver dados locais, mostre ao jogador qual personagem, conta e snapshot serão vinculados. Exija confirmação e faça cópia preventiva antes de enfileirar qualquer gravação. Preserve a origem legada e seu histórico local.
3. Com revisão remota zero, envie apenas o snapshot confirmado com motivo `migrate` e revisão esperada zero. Se outro dispositivo gravar primeiro, a RPC devolverá conflito.
4. Se a nuvem já tiver uma ficha, mostre as duas versões para o jogador manter a da nuvem ou resolver a divergência explicitamente. Qualquer atualização remota usa o fluxo de conflito. O histórico local anterior permanece disponível na origem.

## Riscos e validação

- **Dados locais e dispositivo compartilhado.** O IndexedDB depende da origem, do perfil e das permissões do navegador. Limpar os dados do site, usar navegação privada ou trocar de aparelho pode remover o único exemplar de alterações pendentes. Sair da sincronização oculta a cópia vinculada e volta à ficha local original. Os dados no navegador e os arquivos já baixados continuam nos respectivos perfis e pastas. Use perfis de navegador separados ao compartilhar um dispositivo.
- **Exposição e credenciais.** Teste com contas fictícias proprietária e visitante, sessão ausente, sessão anônima e conta revogada. Verifique leitura de snapshot e histórico, recusa de acesso cruzado, chamadas diretas à RPC e bloqueio de gravação fora dela. Teste que o esquema privado permanece fora do PostgREST e que o build público, URLs, exportações e logs não contêm segredos. Revise a política de conteúdo e a renderização de dados importados.
- **Concorrência e falhas.** Simule dois gravadores na mesma revisão, resposta perdida após commit, UUID repetido com outros dados, falha na gravação de histórico e revogação. Verifique que a ficha permaneça intacta após payload vazio, formato desconhecido, JSON inválido ou tentativa de reviver versão antiga. Valide ainda bloqueio de migração em ficha remota preenchida e recuperação como nova revisão.
- **Operação.** A transferência exige administrador autorizado e fica registrada em auditoria. O SQL impede a exclusão de uma conta ainda vinculada. As revisões são preservadas e o crescimento do histórico deve ser acompanhado. Qualquer concessão de acesso à mestra exige autorização explícita.
- **Integração.** Em Supabase descartável, aplique os arquivos em ordem usando o mesmo papel previsto para as migrações remotas. Confirme que ele consegue preparar o papel interno e conceder acesso às funções de Auth. Repita os testes via Auth e Data API. Valide criação administrativa, login por senha, persistência entre acessos, renovação em várias abas, edições offline, sincronização ao reabrir no Chrome Android e Safari iOS, alternância de contas, limite de armazenamento e exportação/importação HTML e JSON. Compare hashes ou conteúdo dos snapshots antes e depois da migração. Valide os três estados de salvamento com perda real de rede e falhas induzidas.
- **Ativação.** Exija autorização específica antes de ativar uma integração nova ou ampliar o acesso no projeto oficial. Revise RLS, confirme backups e valide a reversão antes de ativar. Em caso de problema, suspenda envios e preserve fila, dados locais e versões remotas.

### Testes SQL locais

A sequência abaixo cobre o contrato-base e o teste SQL de Eblis. Para a cobertura das outras fichas, siga as migrações e cenários indicados em [Nyara](nyara-regras.md#validação-local) e [Lexo’h](lexoh-regras.md#testes). Use PostgreSQL moderno com uma base e um cluster descartáveis. O stub de Auth cria papéis no cluster para simular os papéis e JWTs do Supabase. Execute em ordem, como administrador do cluster de teste, com `psql -X -v ON_ERROR_STOP=1`. Configure a variável de sessão de teste para as duas fixtures. O stub serve apenas para o teste local. Em Supabase descartável, use papéis e sessões reais para a validação complementar.

```sh
PGOPTIONS='-c antaroth.test_disposable=on' psql -X -v ON_ERROR_STOP=1 \
  -f tests/antaroth-sync-auth-stub.sql \
  -f supabase/migrations/20261128162828_antaroth_sync_tables.sql \
  -f supabase/migrations/20261128162830_antaroth_sync_rpc.sql \
  -f supabase/migrations/20261128163811_antaroth_sync_administration.sql \
  -f supabase/migrations/20261128172931_antaroth_hosted_auth_context.sql \
  -f tests/antaroth-sync.sql
```
