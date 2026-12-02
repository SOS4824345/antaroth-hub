# As Torres de Antaroth

Uma roda interativa para selecionar os seis personagens da campanha de RPG mestrada por Alice. Eblis, Nyara e Lexo’h têm fichas individuais. Os outros três personagens abrem seus registros reservados.

## Executar localmente

Com Python 3 disponível, execute na raiz:

```sh
./iniciar.sh
```

Abra [127.0.0.1:8080](http://127.0.0.1:8080/). Use Ctrl+C no terminal para encerrar. O script usa sua própria pasta como raiz mesmo quando chamado pelo caminho absoluto a partir de outro diretório.

O hub usa HTML, CSS e módulos JavaScript nativos. Caminhos relativos e `.nojekyll` permitem hospedar o projeto em um subdiretório do GitHub Pages, como `/antaroth-hub/`.

## Usar a roda

- Arraste com o mouse ou toque. Ao soltar, a roda alinha à marca superior o setor mais próximo da posição final.
- Clique ou toque no nome ou no setor de um personagem para selecioná-lo.
- Com o foco na roda, use as setas para girar, Home para o primeiro personagem ou End para o último. Use Tab para chegar ao botão **Abrir ficha**. Esc fecha o diálogo e devolve o foco ao botão.
- A opção **Reduzir movimento**, no rodapé, desativa a inércia e torna o alinhamento imediato. A interface também respeita a preferência do sistema operacional.

## Arquitetura e dados

O SVG em [index.html](./index.html) contém a gravação fixa, as inscrições sobre arcos (`textPath`) e a marca de alinhamento. [wheel-art.js](./js/wheel-art.js) constrói os setores e posiciona os nomes a partir do catálogo [data/characters.js](./data/characters.js). [wheel.js](./js/wheel.js) trata Pointer Events, teclado, inércia e alinhamento via `requestAnimationFrame`. Os nomes permanecem legíveis graças a botões HTML sobre o SVG. [characters.js](./js/characters.js) abre a ficha correspondente ou o registro reservado do personagem.

Os símbolos e as paletas são a representação visual definitiva dos personagens. Nas fichas HTML, carregue [themes.css](./css/themes.css) e [character-symbol.css](./css/character-symbol.css) com caminhos relativos à página. Aplique a chave `theme` do personagem a um elemento ancestral do símbolo, como no exemplo de Eblis abaixo.

```html
<section data-theme="sangue">
  <h2>Eblis</h2>
  <span class="character-symbol" aria-hidden="true"><span></span></span>
</section>
```

## Armazenamento compartilhado das fichas

Cada ficha usa o ID permanente do catálogo. [sheets.js](./js/sheets.js) oferece as operações de ficha e [sheet-autosave.js](./js/sheet-autosave.js) agrupa as edições automáticas. Esses módulos são usados pelas fichas de [Eblis](./fichas/eblis.html) e [Nyara](./fichas/nyara.html).

### Carregar e salvar

```js
import { loadSheet } from './js/sheets.js';
import { createSheetAutosave } from './js/sheet-autosave.js';

const characterId = 'eblis';
const current = await loadSheet(characterId);
const aviso = document.querySelector('#aviso');
const autosave = createSheetAutosave(characterId, {
  revision: current?.revision ?? 0,
  onStatus: ({ message }) => { aviso.textContent = message; },
});
```

O exemplo pressupõe o elemento `aviso` da futura ficha, com `role="status"`. Chame `autosave.schedule(dados)` após cada edição e `await autosave.flush()` antes de sair ao usar um controle da própria página. O salvamento automático espera 450 ms de pausa por padrão. O callback recebe os estados `pending`, `saving`, `saved`, `conflict` e `error`, com mensagem em português. A confirmação só chega após a transação concluir.

O salvamento compara objetos JSON depois de ordenar as chaves. Um conteúdo idêntico mantém a mesma revisão. O histórico contém até 30 versões distintas gravadas, incluindo a atual. `listSheetVersions(id)` retorna as mais novas primeiro. `restoreSheetVersion(id, revisãoAntiga, revisãoAtual)` grava o conteúdo escolhido como uma nova revisão e mantém o estado anterior no histórico, sujeito ao limite de retenção.

Importar, restaurar e salvar exigem a revisão que a ficha carregou, ou zero para uma ficha nova. Se outra aba gravar antes, a operação recebe `CONFLICT` e o contexto da revisão atual. O salvamento automático mantém o rascunho em memória, acessível por `getDraft()`. Em um conflito, carregue a revisão mais nova, deixe o jogador comparar com o rascunho e inicie uma nova sessão apenas após a resolução. Em falha de armazenamento, o jogador pode tentar `flush()` novamente depois de resolver a causa. O rascunho ainda não confirmado pode se perder se a aba fechar.

Antes de uma importação ou recuperação deliberada, resolva os rascunhos pendentes. Após a operação, inicie o salvamento automático com a revisão retornada.

### JSON e recuperação preventiva

- `exportSheetBackup(id)` retorna um `Blob` JSON com a ficha salva. O arquivo leva o ID, a versão do envelope, a versão dos dados e o conteúdo atual. O histórico e as cópias preventivas residem no navegador.
- `inspectSheetBackup(id, arquivo)` retorna os dados validados para conferência. Depois que o jogador decidir, `importSheetBackup(id, arquivo, revisãoAtual)` revalida o arquivo e exige que a revisão continue atual. A importação aceita `File`, `Blob` ou texto JSON UTF-8, com até 2 MiB de arquivo e 256 KiB de dados JSON por ficha. Formatos e versões desconhecidos, personagens diferentes, campos reservados e dados inválidos são recusados.
- Quando há substituição, a gravação guarda uma cópia preventiva da ficha anterior na mesma transação. `getSheetSafetyBackup(id, 'import')` recupera a cópia preventiva mais recente de importação. `getSheetSafetyBackup(id, 'migration')` recupera o registro original da migração. A operação que falhar mantém a ficha, o histórico e as cópias anteriores intactos.

### Atualização e exportação HTML

O IndexedDB `antaroth-hub` usa a versão 3. A versão 2 acrescentou os armazenamentos de ficha, histórico e cópias preventivas. A versão 3 acrescenta as lojas do piloto sem substituir registros de versões anteriores. A preferência `reduceMotion` continua no mesmo lugar. O acesso à ficha migra o registro legado para o esquema 1 e guarda uma cópia preventiva. São aceitos registros planos sem versão, objetos simples do tipo `{ characterId, data }` e o envelope explícito `{ characterId, schemaVersion: 0, data }`. Se um formato legado não puder ser convertido em segurança, o acesso avisa sobre a falha e preserva o original. Se uma aba antiga bloquear a atualização, feche as outras abas de Antaroth e tente novamente.

A ficha do Eblis usa o snapshot JSON versionado de [sheet-format.js](./js/sheet-format.js) no bloco de dados do HTML exportado. Abra a cópia em um navegador moderno, inclusive sem rede. Estilos, fontes, dados e funções são incorporados no arquivo. O histórico da cópia offline dura apenas a sessão. Para guardar as alterações, exporte um novo HTML ou JSON. A ficha online conserva sua revisão no IndexedDB, e abrir um HTML antigo não a substitui.

### Limitações do armazenamento local

O IndexedDB pertence ao perfil do navegador e à origem (protocolo, domínio e porta). Outro navegador, perfil, dispositivo ou endereço começa com seu próprio armazenamento. Limpar os dados do site pode apagar fichas, histórico, preferências e cópias preventivas. Navegação privada, permissões, falta de espaço e políticas de descarte do navegador também podem impedir ou apagar gravações. Guarde backups JSON em um local privado fora do navegador e fora da pasta servida e do Git. O JSON é legível em texto claro.

## Usar a ficha do Eblis

Selecione Eblis na roda e clique em **Abrir ficha**. É possível reconstruir a ficha do zero. Abra **Histórico e backups** para revisar uma recuperação, importar o HTML ou o JSON antigo e exportar a ficha ou o rascunho. Use **Ajustes da ficha** para exceções e PV de níveis anteriores. Os limites são calculados e os saldos desconhecidos ficam em branco. Consulte as [decisões técnicas de regras](./docs/eblis-regras.md) para as ambiguidades e as fontes.

Durante a sessão, use as barras de vida e Corrupção e os atributos no início da ficha. A tabela de perícias tem quatro colunas e abre rolagem e ajustes em controles separados. Armas, runas, magias e itens comuns compartilham a capacidade do inventário. Abra um registro para consultar sua descrição, mover runas ou conjurar. Use **Editar** para alterar propriedades como quantidade, espaços e recarga.

Em telas pequenas, use a navegação inferior para alternar entre Combate, Perícias, Inventário, Habilidades e Arquivo. Vida e Corrupção continuam à mão. Em **Arquivo**, escolha o formato para preparar a exportação e toque no link **Baixar**. Quando o navegador oferecer compartilhamento de arquivos, também é possível usar sua folha de compartilhamento. Os controles continuam disponíveis no navegador, sem instalação.

## Verificar alterações

A configuração do Eblis aponta para o Supabase oficial. Após o cadastro e o vínculo administrativo da conta, abra Eblis pela roda e informe a senha. Use **Continuar neste dispositivo** para acessar a ficha local. O navegador mantém a sessão e retoma automaticamente a fila quando há conexão. Use **Arquivo → Sincronização** para sair. A primeira migração de uma ficha local exige confirmação. Os backups continuam funcionando offline. Veja a [arquitetura](./docs/arquitetura-sincronizacao.md) e o [procedimento para cadastrar e vincular a conta](./docs/validacao-supabase-local.md).

Teste os seis setores com clique, arraste e teclado. Confirme que selecionar atualiza o personagem e que **Abrir ficha** abre a ficha de Eblis, Nyara ou Lexo’h e o diálogo reservado dos demais personagens. Verifique o toque em viewport móvel, a redução de movimento após recarregar e o carregamento por HTTP sob `/antaroth-hub/`.

Os testes automatizados de armazenamento usam Python e Playwright apenas no ambiente de desenvolvimento. Com o ambiente de testes ativado, execute:

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/test_sheet_storage.py
python tests/test_eblis.py
python tests/test_mobile.py
node --test tests/eblis-rules.test.mjs
```

A suíte usa uma origem HTTP temporária e perfis descartáveis com dados fictícios. Para executar também no Firefox, instale-o com `python -m playwright install firefox` e defina `ANTAROTH_TEST_BROWSER=firefox` ao chamar o teste.

No teste mobile, execute também `python -m playwright install webkit` e rode `ANTAROTH_TEST_BROWSER=webkit python tests/test_mobile.py`. A suíte usa perfis de dispositivos e simula as mudanças de viewport provocadas pela abertura do teclado. Para validar a interface nativa do teclado ou do gerenciador de arquivos, use um aparelho.


## Usar a ficha da Nyara

Selecione Nyara na roda e clique em **Abrir ficha**. No celular, use a navegação inferior para acessar combate, perícias, inventário, habilidades e arquivo. Em **Arquivo**, consulte as anotações da campanha, importe um backup com prévia, recupere uma versão ou exporte HTML offline e JSON. Os valores e recursos que dependem da classe podem ser informados manualmente até confirmação da mestra.

A ficha funciona localmente no IndexedDB. A sincronização por senha depende do vínculo da conta no Supabase. Consulte as [regras usadas e os passos para cadastrar e vincular a conta](./docs/nyara-regras.md). Para validar localmente, execute `node --test tests/nyara-rules.test.mjs` e `python tests/test_nyara.py` com Playwright instalado.


## Usar a ficha de Lexo’h

No hub, selecione Lexo’h na roda e abra a ficha. Informe o nível e os atributos para calcular os limites da Prometida. Na seção **Combate**, use Vida, Corrupção, Bruma e as rolagens. Abra **Habilidades** para conferir e usar os recursos disponíveis no nível atual. Consulte as [regras, cadastro e validação de Lexo’h](./docs/lexoh-regras.md).
