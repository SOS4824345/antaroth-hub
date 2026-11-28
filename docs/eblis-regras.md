# Decisões de implementação da ficha do Eblis

## Fontes

A ficha usa as regras gerais do PDF do sistema e as regras do Mártir e dos dogmas no documento oficial de classes. A cópia de referência da classe foi usada para conferência. Os arquivos privados HTML e JSON foram inspecionados localmente para identificar o esquema antigo. O bloco `script#embedded-data` do HTML tinha o mesmo conteúdo do JSON extraído. Os scripts do backup antigo ficaram inertes e seus arquivos não integram o projeto.

## Pontos de interpretação

| Regra | Comportamento da ficha |
| --- | --- |
| Esquiva | A classe apresenta 10 + Reflexos. O PDF geral apresenta Defesa + BP. A primeira é o padrão da ficha e a segunda está disponível em Ajustes manuais. Ambas exigem proficiência em Reflexos, um ataque não mágico e declaração prévia. Fome desabilita a reação enquanto a condição estiver ativa. |
| Bloqueio | Exibe o total de Tenacidade apenas com proficiência. O jogador declara antes da rolagem, contra ataque não mágico. O efeito reduz dano e confirma o acerto. |
| Ganho de PV | No nível 1, usa 24 + VIG. A partir do nível 2, soma 5 + VIG de cada avanço ao total inicial. O jogador pode informar o VIG histórico de cada nível ou lançar diretamente os PV máximos. O VIG atual não recalcula níveis anteriores. |
| Conjuração | As DT 16/18/20 listadas após as regras de conjuração são usadas como referência do teste de Poder para gastos de 1/2/3 usos. Gastos maiores exigem DT manual. A falha gera Corrupção igual aos usos gastos, com a redução de Resistir ao Profano II. O efeito ainda é conjurado. A DT separada de resistência do alvo é 8 + bônus de Poder, mais o bônus confirmado de Rituais Poderosos I e o ajuste manual. |
| Rituais Poderosos II | A redação diz “resistir a magias” e deixa ambíguo se o bônus do segundo grau altera a DT ofensiva. A ficha deixa a aplicação do segundo grau a cargo da mestra, pelo campo de ajuste. |
| Dano de magia | Força de Vontade I soma CAR a partir do nível 3. A partir do nível 7, o bônus exibido é de Poder, seguindo a substituição descrita no segundo grau. A ficha não converte texto livre de dano em rolagens automáticas. |
| Pacto da Morte | Entrar a 0 PV mantém o prazo sem valor inicial. O jogador informa as rodadas. Uma falha de perícia com DT informada, uma falha de Poder registrada ou o controle explícito de falha desconta uma rodada quando o prazo é conhecido. Chegar a 0 rodadas não decreta morte. A transição registrada de 0 a exatamente 1 PV acrescenta 1 Corrupção uma vez. Importar ou abrir a ficha não conta como transição. |
| Liturgia e usos | Dogmas não são escolhidos pela ficha. O máximo segue BP, CAR ou o limite de descanso indicado. Um saldo ausente continua em branco. O jogador registra o uso e confirma as situações ficcionais. Manutenção de Dor e Ansiedade e aplicação de seu custo são controles separados. O descanso longo restaura os saldos respaldados pela regra, sem resetar Flagelo, cujo texto não especifica a recarga, nem recarregar runas. |
| Habilidades condicionais | Transmitir a Palavra e Heterodoxo registram uso e Corrupção por comando explícito. Invólucro da Dor requer uma entrada recente em Morrendo, uma runa consumida com saldo conhecido e confirmação do jogador de que foi em combate. Contato Extraplanar e efeitos dependentes de interpretação são exibidos como referência. |
| Treinamentos e ajustes | Poder, Misticismo e Persuasão são proficiências obrigatórias. As adicionais seguem 6 + INT, com ajuste manual. A ficha não distribui aumentos de atributos. Reduzir o nível ou limite mantém seleções que já existiam para conferência. O uso de dogmas abaixo do pré-requisito fica indisponível. |
| Inventário | Armas, runas, magias e itens comuns compartilham o limite 6 + FOR, salvo ajuste manual. Quantidade e espaços por unidade ausentes contam como 1 para o cálculo, sem alterar o dado salvo. A bolsa aceita runas a partir do nível 3, com limite de 2 unidades, ou 4 a partir do nível 5. A transferência move o registro inteiro. Consumir Arcano libera o espaço de uma unidade elegível por registro e acrescenta um uso máximo enquanto a habilidade for aplicável. |

## Importação e armazenamento

O ID permanente é `eblis`. A ficha usa os mesmos armazenamentos e transações do hub. O documento carrega `eblisVersion: 1` dentro do snapshot compartilhado. Backups antigos válidos são lidos localmente, mostram as divergências em relação aos cálculos e só substituem a ficha após confirmação. O documento guarda uma cópia dos campos legados, inclusive os que não têm correspondência visual. Valores numéricos divergentes entram como ajustes explícitos. Descrições ficam como texto e nunca são executadas como HTML. Campos como saldo, quantidade ou ocupação permanecem em branco no registro quando a fonte não os informa. O HTML pode ter até 4 MiB para comportar o código e os recursos incorporados, e seu conteúdo útil passa pelos mesmos limites do JSON da ficha.

O cálculo do inventário trata as marcações de bolsa e de Consumir Arcano como escolhas armazenadas. Se um nível menor ou um backup trouxer marcações que excedem a capacidade, a parte excedente volta a contar no inventário e a ficha avisa sem remover os registros nem apagar as marcações. Adições e edições comuns passam pela validação antes de serem gravadas. A revisão visual continua a ler diretamente fichas preenchidas no esquema 1, sem regravar dados ao abrir.

Ao migrar uma ficha legada já presente no IndexedDB, abrir a página interpreta a revisão salva sem regravar a ficha. Importar e recuperar usam verificação de revisão e preservam o histórico compartilhado. A opção de recarregar após conflito exige confirmação e o rascunho pode ser exportado antes.

O HTML exportado incorpora o snapshot em um bloco JSON inerte, os estilos, o selo, a licença e os arquivos de fonte e textura, e os módulos JavaScript da ficha. Uma cópia aberta de `file://` trabalha em memória para evitar depender de comportamento variável do IndexedDB em arquivos locais. Reexporte o HTML ou o JSON para levar as alterações; o HTML original e a ficha do hub continuam separados. A importação explícita é o caminho para transferir uma cópia offline de volta à ficha do hub.
