# Roadmap

## Etapa 1 · Roda de personagens

- [x] Implementar a roda SVG com seleção por setor, arraste, toque e teclado.
- [x] Alinhar o setor selecionado e aplicar a paleta individual.
- [x] Separar a seleção da ação de abrir a ficha e consolidar os símbolos definitivos.

## Etapa 2 · Infraestrutura compartilhada

- [x] Implementar salvamento automático por ID permanente e revisão, com proteção contra conflitos de abas.
- [x] Guardar até 30 versões por personagem e recuperar revisões preservando o estado anterior.
- [x] Importar e exportar JSON com validação e cópia preventiva.
- [x] Preservar o banco anterior e migrar registros sob demanda.

## Etapa 3 · Ficha individual do Eblis

- [x] Integrar a ficha do Mártir à roda e ao armazenamento local.
- [x] Implementar combate, perícias, liturgia, progressão, inventário e registros da campanha.
- [x] Reaproveitar os dados do backup antigo por importação local com prévia.
- [x] Exportar e reabrir a ficha autossuficiente offline.
- [x] Documentar as decisões de regras e testar com dados fictícios.
- [ ] Conferir com Alice as interpretações pendentes registradas nas decisões técnicas.

## Etapa 4 · Sincronização híbrida

- [x] Levantar o armazenamento local, definir o contrato de sincronização e preparar as migrações SQL e os testes de banco.
- [x] Validar exposição na Data API e políticas RLS com duas contas fictícias num Supabase descartável.
- [x] Implementar o piloto do Eblis com cache por conta, fila transacional no IndexedDB, confirmação de migração local, resolução de conflitos e histórico remoto.
- [x] Validar conflito, retomada offline, recuperação do histórico e exportações do piloto em perfis de navegador descartáveis.
- [x] Manter todas as versões remotas e preparar transferências auditadas e leitura delegada sem concessões iniciais.
- [x] Implementar entrada do Eblis por senha com identificador interno, sessão persistente e saída entre abas.
- [x] Aplicar e validar as migrações no Supabase oficial e configurar a ficha do Eblis para usar o projeto.
- [x] Criar e vincular administrativamente a conta do Eblis e validar seu acesso no Supabase oficial.
- [ ] Validar a primeira sincronização autenticada entre computador e celular no site publicado.
- [ ] Validar em Android e iOS físicos.
- [ ] Acrescentar validadores dos demais personagens à medida que suas fichas forem implementadas.

Consulte a [arquitetura e o roteiro de validação](docs/arquitetura-sincronizacao.md).

## Etapa 5 · Ficha individual da Nyara

- [x] Integrar à roda e implementar a ficha mobile-first com selo e paleta jade.
- [x] Reutilizar IndexedDB, histórico, importação e exportação. Preparar o cliente por senha e o validador de sincronização.
- [ ] Confirmar com Alice a classe e a progressão para implementar as automações específicas.
- [x] Aplicar a migração da Nyara no projeto oficial e habilitar o cliente de sincronização.
- [x] Vincular a conta da Nyara e verificar isolamento no Supabase oficial.
- [ ] Validar a primeira entrada da jogadora no site oficial.

Consulte as [regras e a ativação da Nyara](docs/nyara-regras.md).

## Ficha individual do Lexo’h

- [x] Implementar a ficha mobile-first e a progressão da Prometida até o nível 15.
- [x] Integrar armazenamento, importação, histórico e backups HTML/JSON.
- [x] Preparar a migração e a configuração de autenticação para a futura conta.
- [ ] Confirmar as interpretações pendentes com Alice e colher preferências visuais da jogadora.
- [x] Aplicar a migração oficial e habilitar o cliente de sincronização.
- [ ] Cadastrar e vincular a conta da jogadora e validar a primeira entrada oficial.

Consulte as [regras e a ativação do Lexo’h](docs/lexoh-regras.md).

## Observatório

- [x] Integrar o Despertar, a Câmara, a Vigilância e as Comunicações em uma prévia descartável.
- [x] Isolar os experimentos no laboratório e preparar o pacote de publicação manual.
- [x] Confirmar a estrutura do projeto oficial e verificar um backup recuperável.
- [x] Aplicar as migrações da Vigilância e das Comunicações, corrigir as ACLs oficiais e vincular Alice.
- [ ] Validar a publicação em modo `comunicacoes` e a primeira sessão oficial de Alice.

Consulte o [procedimento de ativação e recuperação](docs/observatorio-integracao.md).

## Etapas futuras

- [ ] Definir e implementar as fichas dos demais personagens sob solicitações próprias.
- [ ] Revisar o conteúdo público e publicar somente mediante autorização expressa.
