# Ficha de Luccis

O pedido de implementação confirma **Luccis como Escolhido no nível 2**. A ficha começa com o nível confirmado e mantém em branco atributos, saldos, proficiências adicionais e registros pessoais. Luta e Tenacidade são obrigatórias pela classe. A afinidade estelar, o Eixo e a troca de corpos com Nyara podem ser registrados pelo jogador em Campanha e Anotações.

As regras vêm da aba **Escolhido** de *Classes Torres*, versão de 02/12/2026, e de *Sistema Torres*, pp. 1–3 e 7–11. A Bíblia registra eventos da campanha e redações anteriores. [Classes Torres](https://docs.google.com/document/d/1z0NbGwoJEFbDRye3iHhjwif9gsszBdE_GVnydzgmqkk/edit?tab=t.g0cr6cvdykgy) · [Sistema Torres](https://drive.google.com/file/d/10bqCxLCyyZKlPU0bolb_5YdIYyx1K0UI/view) · [Bíblia de Antaroth](https://docs.google.com/document/d/1RkyzUjFYOnyt9sGnE17UEXdb8TUNY-c1CJjbe5zBmlo/edit?tab=t.0)

## Cálculos e progressão

- Vida inicial é 30 + VIG + FOR. Some 6 + VIG por avanço. A partir do nível 6, Fortitude acrescenta o BP daquele avanço. Use FOR inicial e VIG por nível para calcular Vida com histórico. **Vida máxima** aceita o valor confirmado pela mesa quando o histórico está incompleto.
- Corrupção máxima é 10 + CAR e Defesa é 10 + AGI. A Esquiva requer Reflexos treinada e usa 10 + Reflexos. O ajuste de combate permite usar Defesa + BP, conforme o PDF geral. Bloqueio usa Tenacidade e confirma o acerto. Resistência Mágica amplia o Bloqueio a ataques mágicos e mantém o teste de resistência. A ficha registra uma reação por turno.
- A classe concede 3 + INT proficiências adicionais. O deslocamento inicial é 9 m e a capacidade comum é 6 + FOR. Sobrecarga segue a regra compartilhada do Hub e usa na rolagem o atributo efetivo da perícia.

| Nível | BP | Máximo de Dados de Alma | Habilidades publicadas |
| ---: | ---: | ---: | --- |
| 1 | 2 | 8 | Detectar Alma, Dobrador Anímico I (Absorver I e Defletir I), Resistência Mágica |
| 2 | 2 | 8 | Dobrador Anímico II (Compreender), Armadura Etérea |
| 3 | 2 | 8 | Dobrador Anímico III (Defletir II e Repetir I), Vencer ou Vencer |
| 4 | 3 | 9 | Aumento de Atributo I, Aparar |
| 5 | 3 | 9 | Combate Maciço, Potência, Dobrador Anímico IV (Absorver II, Sangrar, Defletir III e Repetir II), Ataque Adicional |
| 6 | 3 | 9 | Fortitude |
| 7 | 4 | 10 | Dobrador Anímico V (Transcender) |
| 8 | 4 | 10 | Traçar Destino |
| 9 | 4 | 10 | Dobrador Anímico VI (Amputar e Transmutar) |
| 10–11 | 5 | 11 | — |
| 12 | 5 | 11 | Aumento de Atributo III |
| 13–14 | 6 | 12 | — |
| 15 | 6 | 14 | — |

## Automação e arbitragem

- **Dados de Alma** acompanham saldo, máximo por nível e ajustes manuais. A recuperação permanece manual, inclusive após descanso. O descanso longo reinicia as tentativas de Vencer ou Vencer.
- **Detectar Alma** e **Compreender** registram a descrição confirmada pela mestra. **Absorver** mostra a redução de dano em pontos e encerra esses registros ao fim da cena. A partir do nível 3, um elemento pode ficar registrado para **Repetir**. A combinação de reduções simultâneas depende da mestra.
- **Defletir** sorteia um dos 12 elementos. A ficha usa a ordem da lista da Armadura Etérea para associar as faces do d12. A lista de resistências da armadura é limitada pelo BP. Magnitude, duração e combinação permanecem abertas.
- **Vencer ou Vencer** apresenta o dado escolhido e o total de Tenacidade com VIG. Cabe à mestra indicar qual resultado conta para o limiar e confirmar a sequela da segunda tentativa. O jogador aplica o retorno a 1 PV no diálogo.
- **Aparar**, **Combate Maciço**, **Potência**, **Sangrar**, **Transcender**, **Traçar Destino**, **Amputar** e **Transmutar** recebem condições de uso, custos, dados, DTs e contadores conforme as seções da classe. A ação **Próximo turno** libera a reação, Aparar e Potência e permite manter Transcender mediante o custo do turno. Se Combate Maciço e sobrecarga coincidirem, o diálogo pede o modo de rolagem decidido pela mestra.
- O jogador confirma ações narrativas e qual ataque aciona as manobras. A mestra decide a aplicação de Sangrar, o efeito de Amputar, a aplicação e duração do ponto fraco de Transmutar e as condições de término ou custo para o aliado em Traçar Destino. Ataque Adicional explica a sequência disponível, e os aumentos de atributo são distribuídos pelos campos editáveis.

## Ficha, distribuição e ativação futura

A ficha usa `luccisVersion: 1` no formato versão 1 do Hub. A URL direta é `fichas/luccis.html`. O cache v11 inclui as dependências e o WebP local. O HTML exportado contém módulos, estilos, selo, arte e snapshot. O histórico e os backups usam o armazenamento existente e o importador aceita somente snapshots do próprio personagem.

O Hub abre a ficha pela roda. No checkout, `luccisCloudConfig = null` mantém a edição local. O pacote em modo `comunicacoes` habilita sincronização por senha, consulta no Observatório e Comunicações. A migração `20261212120000_antaroth_luccis_schema.sql` acrescenta a validação do documento e mantém a revisão zero para a ficha vazia.

O procedimento de ativação reúne a conferência do banco, o registro da migração, a criação da conta, o vínculo, a concessão para Alice e a publicação. [Ativação oficial](ativacao-luccis/README.md) · [Contrato de sincronização](arquitetura-sincronizacao.md) · [Validação descartável](validacao-supabase-local.md)
