# Observatório · Ativação e recuperação

## Estado da entrega

O Despertar abre a entrada por senha. A Câmara aparece após a consulta de autorização do servidor. A leitura usa a revisão atual sincronizada e segue a concessão de cada personagem. As Comunicações têm permissões e histórico próprios. Toda a ativação está desligada na configuração padrão do checkout. Os experimentos e a Câmara demonstrativa permanecem em [observatorio/laboratorio](../observatorio/laboratorio/), separados do pacote do GitHub Pages.

O estado conhecido vem das seis migrações anteriores, do contrato de sincronização e da publicação das três fichas. Nesta auditoria, o conector recusou a leitura de metadados do projeto oficial. As permissões e a compatibilidade foram verificadas no Supabase descartável. A conferência efetiva do banco hospedado é condição para aplicar qualquer migração.

## Ajustes da auditoria

| Achado | Ajuste |
| --- | --- |
| Entrada do hub condicionada ao endereço local | O atalho segue a configuração pública e aparece no subdiretório do Pages quando o pacote habilita o Observatório. |
| A rota da entrada incluía senha de demonstração e uma Câmara acessível por parâmetro ou fragmento | A rota principal exibe somente a entrada real. A Câmara de referência foi arquivada com suas propostas no laboratório. |
| A Câmara importava a apresentação e o selo através do laboratório | A base visual e o selo são arquivos reutilizáveis da implementação definitiva. O pacote público exclui o laboratório inteiro. |
| As migrações usavam a sintaxe de concessão de papéis introduzida no PostgreSQL 16 | A concessão passou a usar a forma já adotada pelas migrações das fichas, sem mudar as permissões efetivas testadas. |

O Despertar mantém seu desenho e controle de movimento. A Câmara mantém a disposição aprovada. O pacote segue a configuração pública das fichas, e o repositório mantém o modo desligado por padrão.

## Verificações desta revisão

- As três suítes de integração com Auth, PostgREST e Postgres descartáveis passaram. Cobriram a projeção de leitura, a recusa de escrita, o isolamento das mensagens e recibos, sessões revogadas e a preservação da gravação atômica e do histórico das fichas.
- O fluxo em Chromium usou o prefixo `/antaroth-hub/`, sessões separadas da mestra e dos três personagens, desktop e larguras móveis emuladas de 320, 360, 390 e 430 px. Foram verificados a entrada pelo hub, a proteção contra abertura da Câmara em outra aba, a saída, a entrega privada e coletiva, os lembretes, os recibos, a fixação, a reconexão, o histórico e o reenvio sem duplicação.
- Um teste adicional confirmou o Despertar animado, a rejeição de senha inválida, a consulta sem edição das três fichas e a exigência de nova autenticação ao voltar com o histórico do navegador.
- Passaram também 28 testes de regras e cliente, três verificações da proteção do Maestro e o teste de empacotamento nos três modos. O laboratório devolveu 404 na cópia empacotada. A revisão dos arquivos públicos encontrou apenas configuração de projeto e chave publicável para o Supabase.

## Antes da mudança

1. O administrador confirma o projeto oficial, a referência da última publicação do Pages e o acesso de recuperação. Registre os identificadores das migrações já aplicadas. Confira por metadados as tabelas de fichas, versões e concessões, o esquema privado, RLS e as duas políticas anteriores substituídas pela Vigilância. Confira também `auth.sessions` (`id`, `user_id`, `not_after`), o papel que executará a migração, a capacidade de criar os papéis internos e a configuração da Data API. O esquema `antaroth_private` deve permanecer fora dos esquemas expostos. Cadastro público e entrada anônima ficam desativados. Em caso de divergência, interrompa a aplicação e compare o esquema com os SQL locais. [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Sessões](https://supabase.com/docs/guides/auth/sessions)
2. Confirme um backup recuperável do ambiente oficial e teste a restauração em destino isolado. Inclua o estado das fichas, revisões, vínculos e concessões. Registre por personagem a titularidade, a revisão atual e a quantidade de revisões, sem copiar conteúdo, senhas ou tokens para o Git ou para o relatório. Se o plano oferecer apenas exportação parcial, confira o que a exportação cobre e complete o procedimento de recuperação antes de avançar. [Backups Supabase](https://supabase.com/docs/guides/platform/backups)
3. Confirme a lista de fichas que Alice poderá consultar e incluir em comunicados coletivos. A lista contém somente fichas vinculadas, habilitadas e concedidas. Confira as concessões existentes antes de substituírem a política antiga. Se houver uma concessão ativa para outro leitor, decida explicitamente com o administrador como tratá-la.

## Registro da correção de permissões

No projeto oficial, as ACLs de sete funções privadas foram corrigidas durante o vínculo da mestra. As duas versões originais continuam registradas. A [migração 20261208120000](../supabase/migrations/20261208120000_antaroth_observatory_function_acls.sql) reproduz a correção em outros ambientes e verifica o estado final mesmo onde as ACLs já estão corretas. Ela não cria contas, vínculos ou mensagens. O registro dessa nova versão no histórico oficial é uma operação administrativa separada da publicação estática. Confira as ACLs antes de reconciliar o histórico. As duas migrações anteriores permanecem intactas.

## Ordem de ativação

1. Com autorização explícita de escrita, aplique somente as migrações pendentes, nesta ordem. Elas são transacionais e deixam as tabelas de fichas, versões e transferências intactas. A primeira estreita as permissões da política de leitura anterior. A segunda cria tabelas privadas independentes para mensagens e recibos. A terceira confere e corrige as ACLs das funções nos ambientes que ainda precisam do ajuste.

   - [20261204120000_antaroth_observatory_readonly.sql](../supabase/migrations/20261204120000_antaroth_observatory_readonly.sql)
   - [20261204174500_antaroth_communications.sql](../supabase/migrations/20261204174500_antaroth_communications.sql)
   - [20261208120000_antaroth_observatory_function_acls.sql](../supabase/migrations/20261208120000_antaroth_observatory_function_acls.sql)

2. Alice escolhe a senha e a digita diretamente no painel do Supabase com o administrador que cria a conta confirmada `alice@antaroth.invalid`. Use uma conta dedicada, sem titularidade de ficha. A senha fica fora do Git, da documentação, de scripts, do chat e de exportações. O administrador entrega somente o UUID confirmado para o vínculo. Com autorização separada para as concessões, aplique a transação descrita no [procedimento de acesso](observatorio-acesso.md), ajustando a lista aos personagens autorizados.
3. Confira as permissões com as próprias sessões e o escopo autorizado. Alice consulta somente as fichas concedidas e não dispõe de escrita ou do histórico remoto das fichas. Um jogador permanece restrito à própria ficha e aos seus recibos, e um visitante não pode consultar a Câmara. Compare a titularidade, as revisões e as quantidades de versões registradas antes da migração. Para testes que gravam, use uma fixture descartável. Uma mensagem de confirmação na produção exige autorização para o conteúdo e os destinatários.
4. O mantenedor registra o commit estável anterior e define **Settings → Pages → Source → GitHub Actions**. Coordene a troca de origem antes de enviar a revisão se a branch estiver configurada para publicação automática. Com autorização para commit, push e publicação, execute manualmente o workflow **Publicar Antaroth Hub** na revisão aprovada, em `comunicacoes` para liberar a entrega inteira ou `vigilancia` para ativar somente a leitura. O workflow usa uma lista explícita de arquivos, sem publicar fixtures, migrações, scripts, documentação ou laboratório. O modo `fichas` desliga a entrada e as Comunicações e preserva a configuração de sincronização dos jogadores. [GitHub Pages com GitHub Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
5. Na URL publicada, valide o fluxo hub → Despertar → senha → Câmara → personagem. Teste consulta e saída da mestra, ficha e acesso às mensagens do jogador autorizado, caminhos relativos, ausência das rotas de laboratório e o comportamento em perfil limpo. Verifique se a sincronização habitual e os backups de cada ficha continuam acessíveis.

## Recuperação

- **Falha de frontend.** Publique o mesmo pacote no modo `fichas` para retirar o Observatório e as Comunicações, ou publique novamente a revisão estável registrada no início. Em caso de regressão na interface de mensagens, `vigilancia` mantém somente o acesso de leitura na interface. Confira o Pages em uma sessão limpa e, em outra sessão, a abertura e a sincronização das fichas.
- **Incidente de acesso.** O administrador autorizado revoga as sessões de Alice no Auth e suspende o vínculo na tabela privada `observatory_operator`. Se um problema de Comunicações exigir bloqueio geral, suspenda no servidor a execução dos seis RPCs públicos `antaroth_comms_*` para `authenticated`, preservando suas tabelas. Os modos do Pages controlam a interface e, sozinhos, não revogam a API. Verifique a recusa efetiva e só reabra as permissões após correção e novo teste.
- **Falha de migração.** Uma migração com erro aborta sua própria transação. Preserve a migração anterior já concluída e investigue o desvio antes de tentar novamente. Se houver necessidade comprovada de restaurar dados, valide a restauração em cópia isolada. Planeje a reconciliação das gravações posteriores ao backup antes de autorizar uma restauração oficial. O retorno do frontend não requer limpar IndexedDB, filas, backups, revisões ou mensagens.

## Sessões em navegador compartilhado

A sessão da mestra fica na memória da aba. Ao sair ou deixar a página, a interface limpa fichas e mensagens e solicita a revogação da sessão. Use **Sair** com rede disponível para confirmar também a revogação no servidor. Em uma aba aberta, outra pessoa com acesso ao mesmo perfil físico pode usar a sessão ainda ativa. Use perfis separados e encerre a aba ao trocar de pessoa. As fichas dos jogadores preservam o login e o IndexedDB por origem e perfil, conforme o contrato existente. Sair não apaga dados locais, filas ou arquivos já exportados. [Contrato de sincronização](arquitetura-sincronizacao.md)
