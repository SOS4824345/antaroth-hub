# As Torres de Antaroth

Central de acesso às seis fichas da campanha de RPG de fantasia sombria mestrada por Alice. A interface principal é uma roda ritualística para selecionar um personagem e acessar sua ficha em uma ação separada. Consulte o README para executar o projeto e o ROADMAP para acompanhar o que falta.

## Arquitetura

- Mantenha a raiz como origem do site estático. Use HTML semântico, CSS e módulos JavaScript nativos, com caminhos relativos e compatibilidade com o subdiretório do GitHub Pages.
- Mantenha o catálogo público em `data/`, a apresentação em `css/` e o comportamento em `js/`. Defina paletas em `css/themes.css` e use identificadores estáveis para personagens.
- Separe a construção da roda SVG, a interação de seleção e a apresentação do personagem. Mantenha suporte a Pointer Events, teclado e movimento reduzido.
- Isole o acesso ao IndexedDB em `js/storage.js`. Use `js/sheets.js` e `js/sheet-autosave.js` nas futuras fichas e mantenha o formato versionado em `js/sheet-format.js`.
- Preserve `preferences` e `characterSheets` da versão 1. Migre registros sob demanda e confirme operações somente após o commit. Verifique a revisão na mesma transação que grava a ficha, o histórico e a cópia preventiva.
- Mantenha fichas individuais separadas do código do sistema. O backup JSON e o HTML offline futuro compartilham o snapshot versionado, com renderização e dados separados.
- Planeje uma ficha HTML própria para cada personagem, com identidade visual individual e componentes compartilhados.
- Adote o modelo híbrido descrito em [Arquitetura de sincronização](docs/arquitetura-sincronizacao.md). O IndexedDB continua sendo a base de edição e salvamento offline. O Supabase oficial tem integração ativa para Eblis. A integração da Nyara está habilitada e a primeira entrada remota depende do vínculo administrativo da conta. Use uma ficha permanente por personagem, acesso vinculado à conta autorizada e cópias locais isoladas por projeto, conta e personagem.
- Separe a revisão local da revisão remota. Grave ficha, histórico local e fila na mesma transação local. Na nuvem, use a RPC versionada com RLS, revisão esperada e identificador idempotente para atualizar ficha e histórico atomicamente. Preserve as duas versões em conflitos e peça confirmação antes de migrar dados locais.

## Desenvolvimento e direção artística

- Use HTML, CSS e JavaScript nativos sem frameworks. Mantenha o site estático e a edição local independente de serviços remotos. A integração do piloto usa apenas Supabase Auth e a Data API. Mantenha-a desativada para o projeto oficial até autorização.
- Priorize responsividade, estados vazios claros, HTML semântico, teclado, foco visível, contraste e preferência por movimento reduzido.
- Trate a acessibilidade em smartphones como requisito obrigatório do hub e de todas as fichas futuras. Preserve a composição desktop aprovada e use uma composição mobile própria, com navegação inferior compacta, acesso imediato à vida, Corrupção e recursos de classe e alvos frequentes de pelo menos 44 × 44 px CSS.
- Garanta que roda, edição, salvamento, importação, exportação e recuperação funcionem por toque, sem instalação e sem rolagem horizontal. Considere recortes e áreas seguras, ampliação do navegador e mudanças da área visível com o teclado. Mantenha o campo focado acessível e preserve identidades e movimento reduzido.
- Trate a roda como um artefato interativo de Antaroth. Preserve o foco exclusivo nas fichas dos personagens. Evite banners, listas de cartões, menus de portal e aparência genérica de imagens de IA.
- Adote a ficha do Eblis como padrão artístico mínimo para todas as futuras fichas. Priorize hierarquia tipográfica, profundidade e textura, legibilidade de vida e Corrupção, perícias compactas, espaçamento e integração entre ornamentos e controles. Preserve a identidade de cada personagem com o mesmo nível de acabamento em computador e celular.
- Preserve a composição aprovada da roda, incluindo animações, texturas, tipografia e grafismos. Os símbolos e as paletas atuais são a representação visual definitiva dos seis personagens.
- Reutilize o componente `css/character-symbol.css` e o tema correspondente em `css/themes.css` nas fichas HTML individuais.
- Reinterprete a lógica gráfica da tábua de Keol Manaf no desenho SVG, com círculos concêntricos, setores, inscrições curvas, filetes e traços de margem. Crie composições próprias e use apenas material licenciado e autorizado.
- Use carvão, osso, pergaminho, ferrugem e vinho escuro, com dourado envelhecido pontual. Prefira texturas de papel e tinta, tipografia legível, ornamentos discretos e transições suaves.
- Respeite os documentos originais da mestra como fonte de verdade. Nunca invente regras, classes, atributos, histórias, magias ou outras informações da campanha. Deixe lacunas explícitas até receber material autorizado.

## Segurança, dados e validação

- A preservação dos dados dos jogadores tem prioridade em qualquer mudança de interface, importação, migração ou exportação.
- Nunca inclua fichas privadas, backups pessoais, arquivos importados, dados de jogadores, credenciais ou outros materiais privados no Git, na pasta servida localmente ou em artefatos públicos. Revise o conteúdo de cada alteração antes de registrá-la ou compartilhá-la.
- Trate importações como dados não confiáveis. Valide formato, versão e tamanho. Nunca execute scripts de fichas HTML nem injete o conteúdo bruto no hub. Planeje recuperação e exportação antes de alterar esquemas de armazenamento.
- Distinga na ficha os estados de salvo na nuvem, salvo no dispositivo e aguardando sincronização e falha no salvamento. Preserve o rascunho após falhas, encaminhe conflitos para resolução explícita e guarde histórico e cópias preventivas por personagem. Explique que limpar os dados do navegador remove as cópias locais e os envios pendentes. Preserve os backups HTML e JSON independentes da conta e da rede.
- Use somente contas criadas pelo administrador e vinculadas por UUID. Para Eblis, solicite apenas a senha e use o identificador sintético `eblis@antaroth.invalid` no Supabase Auth. Mantenha cadastro público e login anônimo desativados. Nunca inclua senhas, tokens de sessão, chaves secretas ou `service_role` no código, Git, logs ou exportações. As credenciais de sessão podem permanecer no armazenamento do navegador para permitir a retomada. Isole-as por projeto, coordene a renovação entre abas e limpe-as ao sair. Valide migrações e RLS em ambiente descartável e confirme o backup antes de modificar o banco oficial.
- Mantenha todas as revisões remotas. Restrinja transferências de titularidade ao administrador autorizado e preserve documento e histórico. Mantenha vazias as concessões de leitura da mestra até autorização explícita. Trate a revisão zero autorizada como ficha vazia. Qualquer falha de leitura deve preservar a cópia local e impedir envios baseados nessa leitura.
- Teste toda alteração por HTTP antes de concluir. Verifique navegação, estados vazios, controles, teclado, foco e layout móvel. Teste caminhos sob um subdiretório quando alterar recursos ou navegação e confirme persistência em recarregamentos quando alterar IndexedDB.
- Execute `python tests/test_sheet_storage.py` ao alterar a persistência. Use somente dados fictícios e perfis e origens descartáveis de teste.
- Valide mudanças de interface em desktop e em telas de 320, 360, 390 e 430 px. Rode `python tests/test_mobile.py` em Chromium e WebKit, incluindo toque, edição, teclado, navegação e arquivos. Registre quando o teclado ou o dispositivo físico só puder ser simulado.
- Nunca faça push, deploy ou qualquer publicação sem autorização expressa do usuário.

## Ficha do Eblis

- Mantenha o identificador `eblis` e a ficha em `fichas/eblis.html`. Preserve o selo e a paleta aprovados. A composição da ficha pode refletir a classe e a atuação do personagem.
- Priorize a simplicidade durante a sessão. Mostre recursos e decisões frequentes na ficha e mantenha ajustes especiais em controles expansíveis. Use uma única capacidade para os objetos carregados e preserve registros acima do limite ao ler backups ou reduzir a capacidade.
- Use a versão oficial das regras gerais e da classe Mártir. Consulte `docs/eblis-regras.md` para decisões documentadas. Não automatize regras ambíguas sem fonte ou decisão da mestra e preserve ajustes de campanha.
- Importe arquivos legados somente após prévia. Extraia os dados do bloco JSON inerte, mantenha descrições e campos desconhecidos e preserve saldos ausentes como desconhecidos.
- Mantenha a exportação HTML autossuficiente e separada do armazenamento do hub. Teste a abertura e reexportação sem rede, além de rodar `python tests/test_eblis.py` e `node --test tests/eblis-rules.test.mjs` ao alterar a ficha.


## Ficha da Nyara

- Mantenha o identificador `nyara` e a ficha em `fichas/nyara.html`, com composição mobile-first, selo do hub e paleta jade e esmeralda. Preserve a roda publicada.
- Consulte `docs/nyara-regras.md`. Mantenha os recursos de classe editáveis até Alice confirmar a classe e a versão das regras. Não preencha dados ausentes da protagonista.
- Mantenha o acesso por senha restrito à própria conta vinculada. Valide o formato `nyaraVersion: 1` de forma independente do Eblis e preserve a revisão zero até o primeiro salvamento com conteúdo.
