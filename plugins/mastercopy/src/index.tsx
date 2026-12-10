import { appHost, pluginApi } from 'openfilm/studio';

const api = pluginApi('mastercopy');

interface Estado { conectado: boolean; painel: string; usuario: string | null; equipe: string | null }
interface Fala {
  id: number; texto: string;
  criativo?: { codigo?: string; titulo?: string; oferta?: string | null; avatar?: string | null; voz?: string | null; decupagem?: { ritmo?: string | null; antes?: number | null; depois?: number | null } | null } | null;
}
interface FichaMidia { resumo?: string | null; papeis?: string[]; uso?: string | null; classificacao?: string | null; ambiente?: string | null; acao?: string | null; leitura?: { sugere?: string | null } | null }
interface Item { id?: number; ref?: string; nome: string; nome_arquivo?: string; arquivo?: string; hash?: string | null; texto?: string; resumo?: string | null; categoria?: string; tipo?: string; miniatura?: string | null; ficha?: FichaMidia | null; papeis?: string[]; porque?: string | null }
interface Tomada { de?: number; ate?: number; tipo?: string; modo?: string; mostra?: string; gatilho?: string }
interface RefItem { ref?: string; nome?: string; origem?: string; estado?: string; frase?: string; erro?: string; nicho?: string | null; vencedora?: boolean; resultado?: string | null; imitar?: boolean; capa?: string | null; visual?: boolean; tomadas?: Tomada[] }
interface NichoItem { id: number; nome: string }

function idDe(item: Item): number | null {
  if (item.id) return Number(item.id);
  const m = /^drive:(\d+)$/.exec(item.ref ?? '');
  return m ? Number(m[1]) : null;
}

export default class MasterCopyPainel extends HTMLElement {
  private estado: Estado = { conectado: false, painel: 'https://painel.mastercopy.online', usuario: null, equipe: null };
  private aba: 'lipsyncs' | 'midias' | 'sons' | 'padrao' = 'lipsyncs';
  private base: Fala | null = null;
  private midias = new Set<number>();
  private sons = new Set<number>();
  private refs: RefItem[] = [];
  private fora = new Set<string>();
  private aberta: number | null = null;
  private nicho: NichoItem | null = null;
  private nichos: NichoItem[] = [];
  private busca = '';
  private erro = '';
  private passo = '';
  private codigo = '';
  private pedidoLista = 0;
  private locais = new Map<string, string | null>();

  connectedCallback(): void {
    this.classList.add('mc-painel');
    garantirEstilo();
    void this.carregar();
  }

  private projeto(): string {
    return this.getAttribute('project-id') ?? '';
  }

  private async carregar(): Promise<void> {
    this.estado = await api.get<Estado>('estado');
    if (this.estado.conectado) {
      await api.get('pastas');
      await this.atualizarLocais();
    }
    this.desenhar();
    if (this.estado.conectado) await this.lista();
  }

  private desenhar(): void {
    const prontas = this.refs.filter((r) => this.naPartitura(r)).length;
    const faltam = Math.max(0, 3 - prontas);
    const quem = this.estado.conectado ? `${this.estado.usuario ?? 'Conectado'} · ${this.estado.equipe ?? ''}` : 'Fora do painel';
    const arquivos = this.midias.size + this.sons.size;
    this.replaceChildren();
    const cab = el('header', 'mc-top');
    cab.append(text(quem, 'mc-quem'));
    if (this.estado.conectado) cab.append(botao('Sair', () => { void this.sair(); }));
    this.append(cab);
    if (!this.estado.conectado) {
      const form = document.createElement('form');
      form.className = 'mc-form';
      const campo = document.createElement('input');
      campo.value = this.estado.painel;
      campo.className = 'mc-campo';
      const ok = botao('Conectar', () => undefined, 'mc-btn-primary');
      ok.type = 'submit';
      form.append(text('Entre com a mesma conta do painel. O código abre no navegador para você aprovar.', 'mc-nota'), campo, ok);
      if (this.codigo) form.append(text(`Aguardando a aprovação. Código ${this.codigo}.`, 'mc-nota'));
      if (this.erro) form.append(text(this.erro, 'mc-erro'));
      form.onsubmit = (ev) => { ev.preventDefault(); void this.conectar(campo.value); };
      this.append(form);
      return;
    }
    const nav = el('nav', 'mc-tabs');
    for (const [id, rotulo] of [['lipsyncs', 'Falas'], ['midias', 'Imagens'], ['sons', 'Sons'], ['padrao', this.base ? `Padrão ${prontas}/3` : 'Padrão']] as const) {
      const b = botao(rotulo, () => { this.aba = id; this.busca = ''; this.desenhar(); void this.lista(); }, 'mc-tab');
      if (this.aba === id) b.classList.add('is-on');
      nav.append(b);
    }
    this.append(nav);
    if (this.aba !== 'padrao') {
      const q = document.createElement('input');
      q.type = 'search';
      q.value = this.busca;
      q.placeholder = this.aba === 'lipsyncs' ? 'Buscar pela fala' : 'Buscar no acervo';
      q.className = 'mc-busca';
      q.onchange = () => { this.busca = q.value; void this.lista(); };
      this.append(q);
    }
    if (this.erro) this.append(text(this.erro, 'mc-erro'));
    this.append(text(dicaDaAba(this.aba), 'mc-dica'));
    if (this.aba === 'midias' && this.base) {
      const pacote = botao(this.passo === 'Baixando o pacote' ? 'Baixando o pacote' : 'Baixar o pacote deste nicho', () => { void this.pacote(); });
      pacote.disabled = this.passo === 'Baixando o pacote';
      this.append(pacote);
    }
    const lista = el('div', 'mc-lista');
    lista.id = 'mc-lista';
    this.append(lista);
    const rodape = el('footer', 'mc-rodape');
    rodape.append(text(`${this.base ? (this.base.criativo?.codigo || `Fala ${this.base.id}`) : 'Sem fala'}${arquivos ? ` · ${arquivos} arquivo${arquivos > 1 ? 's' : ''}` : ''}`, 'mc-status'));
    /* a edição é do agente do chat: ele lê o painel e monta na timeline, à vista */
    const agente = botao(!this.base ? 'Escolha a fala' : 'Editar com o agente', () => { this.pedirAoAgente(); }, 'mc-btn-primary');
    agente.disabled = !this.base || !!this.passo;
    const gerar = botao(this.passo || (faltam ? `Plano do servidor (faltam ${faltam})` : 'Plano do servidor'), () => { void this.gerar(); });
    gerar.disabled = !this.base || faltam > 0 || !!this.passo;
    gerar.title = 'O plano pronto do painel, gravado de uma vez. A edição pelo agente é a principal.';
    rodape.append(gerar, agente);
    this.append(rodape);
    if (this.aba === 'padrao') this.padrao(lista);
    else void this.lista();
  }

  private async lista(): Promise<void> {
    const caixa = this.querySelector('#mc-lista');
    if (!caixa || !this.estado.conectado || this.aba === 'padrao') return;
    const pedido = ++this.pedidoLista;
    const aba = this.aba;
    caixa.textContent = 'Carregando.';
    try {
      const fala = this.base ? `&lipsync_id=${this.base.id}` : '';
      const caminho = aba === 'lipsyncs' ? `projects/${this.projeto()}/lipsyncs?q=${encodeURIComponent(this.busca)}` : aba === 'midias' ? `projects/${this.projeto()}/midias?q=${encodeURIComponent(this.busca)}${fala}` : `projects/${this.projeto()}/sons`;
      const dados = await api.get<{ itens?: Item[] }>(caminho);
      if (pedido !== this.pedidoLista || aba !== this.aba) return;
      caixa.replaceChildren();
      const itens = dados.itens ?? [];
      if (!itens.length) { caixa.append(text('Nada com esse nome.', 'mc-vazio')); return; }
      for (const item of itens) {
        const id = this.aba === 'lipsyncs' ? item.id : idDe(item);
        const marcado = this.aba === 'midias' ? this.midias : this.sons;
        const ativo = this.aba === 'lipsyncs' ? this.base?.id === item.id : id != null && marcado.has(id);
        const linha = el('div', `mc-card${ativo ? ' is-on' : ''}`);
        const txt = el('div', 'mc-txt');
        const fala = item as Fala;
        txt.append(text(this.aba === 'lipsyncs' ? (fala.criativo?.codigo || fala.criativo?.titulo || `Fala ${item.id}`) : item.nome, 'mc-nome'));
        txt.append(text(this.aba === 'lipsyncs' ? linhaDaFala(fala) : linhaDaMidia(item), 'mc-sub'));
        if (this.aba === 'midias' && item.porque) txt.append(text(item.porque, 'mc-porque'));
        if (this.aba === 'midias' && id != null && this.aberta === id) txt.append(text(fichaDaMidia(item), 'mc-ficha'));
        const tipoArquivo = this.aba === 'lipsyncs' ? 'lipsync' : 'drive';
        const local = id != null ? this.locais.has(`${tipoArquivo}:${id}`) : false;
        const hashLocal = id != null ? this.locais.get(`${tipoArquivo}:${id}`) : undefined;
        const novo = local && !!item.hash && !!hashLocal && hashLocal !== item.hash;
        if (local && id != null) linha.append(item.tipo === 'imagem' ? moldura(`/api/plugins/mastercopy/acervo/${tipoArquivo}/${id}`) : playerLocal(tipoArquivo, id, this.aba === 'sons' || item.tipo === 'audio'));
        else {
          const capa = this.aba === 'lipsyncs' && item.id ? enderecoCapa(this.projeto(), 'fala', item.id) : item.miniatura && id ? enderecoCapa(this.projeto(), 'acervo', id) : null;
          if (capa) linha.append(moldura(capa));
        }
        if (novo) txt.append(text('Há uma versão nova no painel. Este PC continua com o arquivo já baixado.', 'mc-porque'));
        linha.append(txt);
        const acoes = el('div', 'mc-acoes');
        if (this.aba === 'midias' && id != null) {
          const midia = id;
          acoes.append(botao(this.aberta === midia ? 'Fechar' : 'Ficha', () => { this.aberta = this.aberta === midia ? null : midia; this.desenhar(); }));
        }
        if (item.arquivo && id != null) {
          acoes.append(botao(novo ? 'Versão nova' : local ? 'No PC' : 'Baixar', () => { void this.baixar(tipoArquivo, id, item); }, local && !novo ? 'is-on' : ''));
        }
        acoes.append(botao(ativo ? 'Na edição' : 'Usar', () => {
          if (item.arquivo && id != null && !local) void this.baixar(tipoArquivo, id, item);
          if (this.aba === 'lipsyncs') { this.base = item as Fala; this.midias.clear(); this.sons.clear(); this.refs = []; this.fora.clear(); this.nicho = null; this.nichos = []; void this.referencias(); }
          else if (id != null) { if (marcado.has(id)) marcado.delete(id); else marcado.add(id); }
          this.desenhar();
        }, ativo ? 'is-on' : ''));
        linha.append(acoes);
        caixa.append(linha);
      }
    } catch (e) { if (pedido === this.pedidoLista && aba === this.aba) caixa.textContent = e instanceof Error ? e.message : 'Falhou.'; }
  }

  private naPartitura(r: RefItem): boolean {
    return r.visual === true && r.imitar !== false && r.estado === 'pronta' && !!r.ref && !this.fora.has(r.ref);
  }

  private padrao(caixa: HTMLElement): void {
    if (!this.base) { caixa.append(text('Escolha a fala em Falas. O padrão é do nicho dela.', 'mc-vazio')); return; }
    if (this.nicho) caixa.append(text(`Nicho ${this.nicho.nome}. A partitura é a ordem das tomadas marcadas. Sem a lista de cortes, o anúncio não conta.`, 'mc-nota'));
    if (!this.nicho && this.nichos.length) {
      caixa.append(text('Esta fala não está numa peça. Escolha o nicho para a edição usar as referências dele.', 'mc-nota'));
      const nichos = el('div', 'mc-acoes');
      for (const n of this.nichos) nichos.append(botao(n.nome, () => { this.nicho = n; void this.referencias(); }));
      caixa.append(nichos);
    }
    const topo = el('div', 'mc-card');
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'video/mp4,video/quicktime,video/webm';
    input.hidden = true;
    input.onchange = () => { const arquivo = input.files?.[0]; if (arquivo) void this.ensinar(arquivo); };
    topo.append(text(this.base.criativo?.codigo || String(this.base.id), 'mc-status'), botao('Ensinar um vídeo', () => input.click()), input);
    caixa.append(topo);
    for (const r of this.refs) {
      const linha = el('div', 'mc-card');
      const txt = el('div', 'mc-txt');
      const origem = r.origem === 'aprendida' ? 'Aprendido' : r.origem === 'computador' ? 'Agora' : 'Painel';
      const marca = [r.resultado || (r.vencedora ? 'Vencedora' : null), r.imitar === false ? 'não copiar' : null, r.nicho, r.estado === 'decupando' ? 'Decupando o ritmo.' : (r.frase || r.erro || '')].filter(Boolean).join(' · ');
      txt.append(text(`${origem} · ${r.nome || r.ref || ''}`, 'mc-nome'), text(r.visual ? marca : `${marca ? `${marca} · ` : ''}Sem a lista de cortes. Não entra como referência visual.`, 'mc-sub'));
      for (const t of (r.tomadas ?? []).slice(0, 8)) {
        const quando = t.de != null ? `${t.de}s` : '';
        txt.append(text([quando, t.tipo, t.modo, t.mostra, t.gatilho ? `“${t.gatilho}”` : null].filter(Boolean).join(' · '), 'mc-tomada'));
      }
      const peca = /^peca:(\d+)$/.exec(r.ref ?? '');
      if (r.capa && peca) linha.append(moldura(enderecoCapa(this.projeto(), 'peca', Number(peca[1]))));
      linha.append(txt);
      const acoes = el('div', 'mc-acoes');
      if (r.visual && r.imitar !== false && r.estado === 'pronta' && r.ref) {
        const ref = r.ref;
        const dentro = this.naPartitura(r);
        acoes.append(botao(dentro ? 'Na partitura' : 'Entrar', () => {
          if (dentro) this.fora.add(ref); else this.fora.delete(ref);
          this.desenhar();
        }, dentro ? 'is-on' : ''));
      }
      if (r.origem !== 'painel' && r.ref && this.base) {
        const ref = r.ref;
        acoes.append(botao('Tirar', () => { void this.tirar(ref); }));
      }
      if (acoes.childElementCount) linha.append(acoes);
      caixa.append(linha);
    }
  }

  private async referencias(): Promise<void> {
    if (!this.base) return;
    try {
      const nicho = this.nicho ? `&nicho_id=${this.nicho.id}` : '';
      const dados = await api.get<{ itens?: RefItem[]; nicho?: NichoItem | null; nichos?: NichoItem[] }>(`projects/${this.projeto()}/referencias?lipsync_id=${this.base.id}${nicho}`);
      this.refs = dados.itens ?? [];
      this.nicho = dados.nicho ?? this.nicho;
      this.nichos = dados.nichos ?? [];
    } catch (e) { this.erro = e instanceof Error ? e.message : 'Falhou.'; }
    this.desenhar();
  }

  private async ensinar(arquivo: File): Promise<void> {
    if (!this.base) return;
    if (!this.projeto()) { this.erro = 'Abra um filme primeiro.'; this.desenhar(); return; }
    this.erro = '';
    try {
      const resposta = await fetch(`/api/plugins/mastercopy/projects/${encodeURIComponent(this.projeto())}/referencias?lipsync_id=${this.base.id}&nome=${encodeURIComponent(arquivo.name)}`, {
        method: 'POST',
        headers: { 'content-type': arquivo.type || 'application/octet-stream' },
        body: arquivo,
      });
      if (!resposta.ok) {
        const corpo = await resposta.json().catch(() => ({})) as { error?: string };
        throw new Error(corpo.error || 'O vídeo não entrou.');
      }
      await this.referencias();
    } catch (e) { this.erro = e instanceof Error ? e.message : 'O vídeo não entrou.'; this.desenhar(); }
  }

  private async tirar(ref: string): Promise<void> {
    if (!this.base) return;
    await api.delete(`projects/${this.projeto()}/referencias?lipsync_id=${this.base.id}&ref=${encodeURIComponent(ref)}`);
    await this.referencias();
  }

  private async atualizarLocais(): Promise<void> {
    const dados = await api.get<{ itens?: { tipo: string; id: number; hash?: string | null }[] }>('acervo');
    this.locais = new Map((dados.itens ?? []).map((i) => [`${i.tipo}:${i.id}`, i.hash ?? null]));
  }

  private async baixar(tipo: string, id: number, item: Item): Promise<void> {
    if (!item.arquivo) return;
    this.erro = '';
    try {
      const guardado = await api.post<{ acao?: string }>('acervo', { tipo, id, nome: item.nome_arquivo || item.nome, hash: item.hash ?? null, arquivo: item.arquivo });
      if (guardado.acao === 'novo') this.erro = 'Há uma versão nova no painel. O arquivo deste PC continua o que você já baixou.';
      await this.atualizarLocais();
    } catch (e) { this.erro = e instanceof Error ? e.message : 'O arquivo não baixou.'; }
    this.desenhar();
  }

  private async pacote(): Promise<void> {
    if (!this.base || !this.projeto()) return;
    this.passo = 'Baixando o pacote';
    this.erro = '';
    this.desenhar();
    try {
      const r = await api.post<{ baixados: number; prontos: number; novos: number }>(`projects/${this.projeto()}/pacote?lipsync_id=${this.base.id}`);
      this.erro = `${r.baixados} baixados, ${r.prontos} já estavam no PC${r.novos ? `, ${r.novos} com versão nova no painel` : ''}.`;
      await this.atualizarLocais();
    } catch (e) { this.erro = e instanceof Error ? e.message : 'O pacote não baixou.'; }
    this.passo = '';
    this.desenhar();
  }

  private async conectar(painel: string): Promise<void> {
    this.erro = '';
    try {
      const dados = await api.post<{ codigo?: string; url?: string; intervalo?: number }>('conectar', { painel });
      this.codigo = dados.codigo ?? '';
      if (dados.url) window.open(dados.url, '_blank');
      this.desenhar();
      for (let i = 0; i < 40; i++) {
        const t = await api.post<Estado & { estado?: string }>('token', { codigo: this.codigo });
        if (t.conectado) { this.codigo = ''; await this.carregar(); return; }
        if (t.estado === 'expirado' || t.estado === 'negado') throw new Error(t.estado === 'negado' ? 'A conexão foi negada.' : 'O código expirou.');
        await new Promise((r) => setTimeout(r, (dados.intervalo || 2) * 1000));
      }
      throw new Error('A aprovação não chegou. Tente de novo.');
    } catch (e) { this.erro = e instanceof Error ? e.message : 'Falhou.'; this.desenhar(); }
  }

  private async sair(): Promise<void> {
    this.estado = await api.post<Estado>('sair');
    this.base = null;
    this.codigo = '';
    this.desenhar();
  }

  /** Escreve o pedido no chat ao lado, com a fala e o que a pessoa marcou aqui. A pessoa envia. */
  private pedirAoAgente(): void {
    if (!this.base) return;
    const ask = (appHost as unknown as { ask?: (r: { text: string; refs: unknown[] }) => void } | null)?.ask;
    if (!ask) { this.erro = 'O chat do editor não está aberto nesta janela.'; this.desenhar(); return; }
    const partes = [`Monte a edição da fala ${this.base.id}${this.base.criativo?.codigo ? ` (criativo ${this.base.criativo.codigo})` : ''} com o Master Copy.`];
    if (this.midias.size) partes.push(`Use estas mídias que separei: ${[...this.midias].map((id) => `drive:${id}`).join(', ')}.`);
    if (this.sons.size) partes.push(`E estes sons: ${[...this.sons].map((id) => `drive:${id}`).join(', ')}.`);
    const refs = this.refs.filter((r) => this.naPartitura(r)).map((r) => r.nome || r.ref).filter(Boolean);
    if (refs.length) partes.push(`Siga a partitura destas referências: ${refs.join('; ')}.`);
    ask({ text: partes.join(' '), refs: [] });
  }

  private async gerar(): Promise<void> {
    if (!this.base) return;
    this.erro = '';
    this.passo = 'Pedindo a edição';
    this.desenhar();
    try {
      const pedido = await api.post<{ id: number; pronta?: boolean; etapa?: string; erro?: string; rotulo?: string; detalhe?: string; status?: number }>(`projects/${this.projeto()}/montagens`, {
        lipsync_id: this.base.id, midias: [...this.midias], sons: [...this.sons], acervo: true, nicho_id: this.nicho?.id ?? null,
        referencias: this.refs.filter((r) => this.naPartitura(r)).map((r) => r.ref),
      });
      let m = pedido;
      for (let i = 0; i < 400 && !m.pronta && m.etapa !== 'erro'; i++) {
        this.passo = m.rotulo || m.detalhe || 'Montando';
        const pe = this.querySelector('footer button');
        if (pe) pe.textContent = this.passo;
        await new Promise((r) => setTimeout(r, 4000));
        m = await api.get<typeof pedido>(`projects/${this.projeto()}/montagens/${pedido.id}`);
      }
      if (m.etapa === 'erro' || !m.pronta) throw new Error(m.erro || 'A edição não ficou pronta.');
      this.passo = 'Gravando o filme';
      const r = await api.post<{ avisos?: string[] }>(`projects/${this.projeto()}/aplicar`, { id: pedido.id });
      this.passo = '';
      this.erro = r.avisos?.length ? r.avisos.join(' ') : '';
      this.desenhar();
    } catch (e) { this.passo = ''; this.erro = e instanceof Error ? e.message : 'Falhou.'; this.desenhar(); }
  }
}

function el(tag: string, classe: string): HTMLElement {
  const n = document.createElement(tag);
  n.className = classe;
  return n;
}

function text(valor: string, classe: string): HTMLElement {
  const n = el('span', classe);
  n.textContent = valor;
  return n;
}

function dicaDaAba(aba: 'lipsyncs' | 'midias' | 'sons' | 'padrao'): string {
  if (aba === 'midias') return 'A ficha diz o que a imagem mostra. Baixar grava o original na Library. A próxima vez toca daqui.';
  if (aba === 'sons') return 'Os sons marcados entram junto da fala.';
  if (aba === 'padrao') return 'A partitura é a ordem das tomadas. Três anúncios com essa lista liberam a edição.';
  return 'A fala escolhida é o vídeo base. Imagens e sons entram em cima dela.';
}

function garantirEstilo(): void {
  if (document.getElementById('mc-painel-css')) return;
  const estilo = document.createElement('style');
  estilo.id = 'mc-painel-css';
  estilo.textContent = `
.mc-painel { --mc:#b3a8ff; --mc-ink:#1a1528; display:flex; flex-direction:column; height:100%; min-height:0; background:var(--bg-panel,#141416); color:var(--text,#f4f2f8); font:13px/1.4 Inter,system-ui,sans-serif; }
.mc-top { display:flex; align-items:center; gap:12px; padding:16px 16px 6px; }
.mc-quem { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:13px; font-weight:650; }
.mc-tabs { display:flex; gap:4px; flex-wrap:wrap; padding:8px 16px 4px; }
.mc-tab { border:0; border-radius:999px; padding:7px 12px; background:transparent; color:var(--text-muted,#b7b3c4); font:650 12.5px/1 inherit; cursor:pointer; }
.mc-tab:hover { background:color-mix(in srgb, currentColor 8%, transparent); color:var(--text,#f4f2f8); }
.mc-tab.is-on { background:color-mix(in srgb, var(--mc) 24%, transparent); color:var(--text,#fff); }
.mc-dica { margin:0; padding:2px 16px 10px; font-size:12px; line-height:1.45; color:var(--text-muted,#a9a4b8); }
.mc-busca { margin:0 16px 12px; font:inherit; color:inherit; background:color-mix(in srgb, currentColor 6%, transparent); border:1px solid color-mix(in srgb, currentColor 14%, transparent); border-radius:10px; padding:9px 12px; }
.mc-busca:focus { outline:none; border-color:color-mix(in srgb, var(--mc) 75%, transparent); }
.mc-lista { flex:1; min-height:0; overflow:auto; display:flex; flex-direction:column; gap:8px; padding:0 12px 12px; }
.mc-card { display:flex; gap:12px; align-items:center; padding:8px; border-radius:12px; border:1px solid transparent; background:color-mix(in srgb, currentColor 4.5%, transparent); }
.mc-card:hover { background:color-mix(in srgb, currentColor 7%, transparent); }
.mc-card.is-on { border-color:color-mix(in srgb, var(--mc) 58%, transparent); background:color-mix(in srgb, var(--mc) 13%, transparent); }
.mc-txt { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
.mc-nome { font-weight:650; font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mc-sub, .mc-porque, .mc-tomada { font-size:12px; line-height:1.35; color:var(--text-muted,#b7b3c4); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mc-ficha { font-size:12px; line-height:1.45; white-space:normal; margin-top:4px; }
.mc-capa { width:84px; height:56px; flex:none; border-radius:8px; overflow:hidden; background:color-mix(in srgb, currentColor 10%, transparent); }
.mc-capa img { width:100%; height:100%; object-fit:cover; display:block; }
.mc-player { width:168px; height:96px; flex:none; border-radius:8px; background:#000; }
audio.mc-player { height:32px; width:168px; }
.mc-acoes { display:flex; gap:6px; flex:none; align-items:center; }
.mc-btn { font:650 12px/1 inherit; color:inherit; background:transparent; border:1px solid color-mix(in srgb, currentColor 22%, transparent); border-radius:8px; padding:7px 10px; cursor:pointer; }
.mc-btn:hover { background:color-mix(in srgb, currentColor 8%, transparent); }
.mc-btn.is-on, .mc-btn-primary { background:var(--mc); color:var(--mc-ink); border-color:transparent; }
.mc-btn-primary { padding:8px 14px; }
.mc-btn:disabled { opacity:.45; cursor:default; }
.mc-rodape { display:flex; gap:12px; align-items:center; padding:10px 16px; border-top:1px solid color-mix(in srgb, currentColor 10%, transparent); }
.mc-status { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:12px; color:var(--text-muted,#b7b3c4); }
.mc-erro { color:#ff9b9b; padding:0 16px 8px; font-size:12.5px; }
.mc-vazio, .mc-nota { color:var(--text-muted,#b7b3c4); padding:4px 4px 8px; font-size:12.5px; line-height:1.45; }
.mc-form { display:flex; flex-direction:column; gap:10px; padding:20px 16px; max-width:420px; }
.mc-campo { font:inherit; color:inherit; background:transparent; border:1px solid color-mix(in srgb, currentColor 18%, transparent); border-radius:10px; padding:9px 12px; }
.mc-painel .mc-tab { border:0; border-radius:999px; }
.mc-painel .mc-tab.is-on { background:var(--mc); color:var(--mc-ink); }
`;
  document.head.append(estilo);
}

function linhaDaMidia(item: Item): string {
  const f = item.ficha ?? {};
  const papeis = (f.papeis ?? item.papeis ?? []).slice(0, 3).join(', ');
  return [item.resumo || f.resumo, f.uso, papeis, f.classificacao && f.classificacao !== 'livre' ? f.classificacao : null].filter(Boolean).join(' · ') || item.categoria || item.tipo || '';
}

function fichaDaMidia(item: Item): string {
  const f = item.ficha ?? {};
  return [f.resumo || item.resumo, f.uso, f.ambiente, f.acao, f.leitura?.sugere].filter(Boolean).join(' · ');
}

function linhaDaFala(f: Fala): string {
  const c = f.criativo;
  const d = c?.decupagem;
  const tempo = d && d.antes != null && d.depois != null
    ? `áudio ${String(d.antes).replace('.', ',')} s → ${String(d.depois).replace('.', ',')} s${d.ritmo ? ` · ${d.ritmo}` : ''}`
    : null;
  const cadeia = [c?.oferta, c?.avatar, c?.voz, tempo].filter(Boolean).join(' · ');
  return cadeia || f.texto;
}

function enderecoCapa(projeto: string, tipo: 'fala' | 'peca' | 'acervo', id: number): string {
  const base = `/api/plugins/mastercopy/projects/${encodeURIComponent(projeto)}`;
  return tipo === 'acervo' ? `${base}/miniatura/${id}` : `${base}/capa/${tipo}/${id}`;
}

function playerLocal(tipo: string, id: number, som: boolean): HTMLElement {
  const media = document.createElement(som ? 'audio' : 'video');
  media.className = 'mc-player';
  media.controls = true;
  media.preload = 'metadata';
  media.src = `/api/plugins/mastercopy/acervo/${tipo}/${id}`;
  return media;
}

function moldura(src: string): HTMLElement {
  const box = el('span', 'mc-capa');
  const img = document.createElement('img');
  img.src = src;
  img.alt = '';
  img.draggable = false;
  img.onerror = () => { box.remove(); };
  box.append(img);
  return box;
}

function botao(rotulo: string, aoClicar: () => void, extra = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `mc-btn${extra ? ` ${extra}` : ''}`;
  b.textContent = rotulo;
  b.onclick = aoClicar;
  return b;
}
