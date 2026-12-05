import { pluginApi } from 'openfilm/studio';

const api = pluginApi('mastercopy');

interface Estado { conectado: boolean; painel: string; usuario: string | null; equipe: string | null }
interface Fala { id: number; texto: string; criativo?: { codigo?: string } | null }
interface Item { id?: number; ref?: string; nome: string; texto?: string; resumo?: string | null; categoria?: string; tipo?: string }
interface RefItem { ref?: string; nome?: string; origem?: string; estado?: string; frase?: string; erro?: string }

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
  private busca = '';
  private erro = '';
  private passo = '';
  private codigo = '';
  private pedidoLista = 0;

  connectedCallback(): void {
    this.style.display = 'flex';
    this.style.flexDirection = 'column';
    this.style.height = '100%';
    this.style.minHeight = '0';
    this.style.font = 'inherit';
    this.style.color = 'inherit';
    void this.carregar();
  }

  private projeto(): string {
    return this.getAttribute('project-id') ?? '';
  }

  private async carregar(): Promise<void> {
    this.estado = await api.get<Estado>('estado');
    this.desenhar();
    if (this.estado.conectado) await this.lista();
  }

  private desenhar(): void {
    const prontas = this.refs.filter((r) => r.estado === 'pronta').length;
    const faltam = Math.max(0, 3 - prontas);
    const quem = this.estado.conectado ? `${this.estado.usuario ?? 'Conectado'} · ${this.estado.equipe ?? ''}` : 'Fora do painel';
    const arquivos = this.midias.size + this.sons.size;
    this.replaceChildren();
    const cab = el('header', 'display:flex;gap:8px;align-items:center;padding:8px 10px;');
    cab.append(text(quem, 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.7;'));
    if (this.estado.conectado) cab.append(botao('Sair', () => { void this.sair(); }));
    this.append(cab);
    if (!this.estado.conectado) {
      const form = document.createElement('form');
      form.style.cssText = 'display:flex;flex-direction:column;gap:8px;padding:12px;';
      const campo = document.createElement('input');
      campo.value = this.estado.painel;
      campo.style.cssText = 'font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:6px;padding:6px 8px;opacity:.8;';
      const ok = botao('Conectar', () => undefined);
      ok.type = 'submit';
      form.append(text('Entre com a mesma conta do painel. O código abre no navegador para você aprovar.', 'opacity:.7;'), campo, ok);
      if (this.codigo) form.append(text(`Aguardando a aprovação. Código ${this.codigo}.`, 'opacity:.7;'));
      if (this.erro) form.append(text(this.erro, 'color:#ef6b6b;'));
      form.onsubmit = (ev) => { ev.preventDefault(); void this.conectar(campo.value); };
      this.append(form);
      return;
    }
    const nav = el('nav', 'display:flex;gap:4px;flex-wrap:wrap;padding:8px 10px;');
    for (const [id, rotulo] of [['lipsyncs', 'Lip syncs'], ['midias', 'B-rolls'], ['sons', 'Sons'], ['padrao', this.base ? `Padrão ${prontas}/3` : 'Padrão']] as const) {
      const b = botao(rotulo, () => { this.aba = id; this.busca = ''; this.desenhar(); void this.lista(); });
      if (this.aba === id) b.style.fontWeight = '600';
      nav.append(b);
    }
    this.append(nav);
    if (this.aba !== 'padrao') {
      const q = document.createElement('input');
      q.type = 'search';
      q.value = this.busca;
      q.placeholder = this.aba === 'lipsyncs' ? 'Buscar pela fala' : 'Buscar no acervo';
      q.style.cssText = 'margin:0 10px 8px;font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:6px;padding:6px 8px;opacity:.8;';
      q.onchange = () => { this.busca = q.value; void this.lista(); };
      this.append(q);
    }
    if (this.erro) this.append(text(this.erro, 'color:#ef6b6b;padding:0 10px 8px;'));
    const lista = el('div', 'flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:4px;padding:0 8px 8px;');
    lista.id = 'mc-lista';
    this.append(lista);
    const rodape = el('footer', 'display:flex;gap:8px;align-items:center;padding:8px 10px;');
    rodape.append(text(`${this.base ? (this.base.criativo?.codigo || `Lip sync ${this.base.id}`) : 'Sem fala'}${arquivos ? ` · ${arquivos} arquivo${arquivos > 1 ? 's' : ''}` : ''}`, 'flex:1;opacity:.7;'));
    const gerar = botao(this.passo || (!this.base ? 'Escolha a fala' : faltam ? `Faltam ${faltam}` : 'Gerar edição'), () => { void this.gerar(); });
    gerar.disabled = !this.base || faltam > 0 || !!this.passo;
    rodape.append(gerar);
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
      const caminho = aba === 'lipsyncs' ? `projects/${this.projeto()}/lipsyncs?q=${encodeURIComponent(this.busca)}` : aba === 'midias' ? `projects/${this.projeto()}/midias?q=${encodeURIComponent(this.busca)}` : `projects/${this.projeto()}/sons`;
      const dados = await api.get<{ itens?: Item[] }>(caminho);
      if (pedido !== this.pedidoLista || aba !== this.aba) return;
      caixa.replaceChildren();
      const itens = dados.itens ?? [];
      if (!itens.length) { caixa.append(text('Nada com esse nome.', 'opacity:.7;padding:8px;')); return; }
      for (const item of itens) {
        const id = this.aba === 'lipsyncs' ? item.id : idDe(item);
        const marcado = this.aba === 'midias' ? this.midias : this.sons;
        const ativo = this.aba === 'lipsyncs' ? this.base?.id === item.id : id != null && marcado.has(id);
        const linha = el('div', `display:flex;gap:8px;align-items:center;padding:6px 8px;border-radius:6px;${ativo ? 'background:color-mix(in srgb, currentColor 8%, transparent);' : ''}`);
        const txt = el('div', 'flex:1;min-width:0;');
        txt.append(text(this.aba === 'lipsyncs' ? (item as Fala).criativo?.codigo || `Lip sync ${item.id}` : item.nome, 'display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;'));
        txt.append(text(this.aba === 'lipsyncs' ? (item as Fala).texto : (item.resumo || item.categoria || item.tipo || ''), 'display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.7;'));
        linha.append(txt, botao(ativo ? 'Na edição' : 'Usar', () => {
          if (this.aba === 'lipsyncs') { this.base = item as Fala; this.midias.clear(); this.sons.clear(); this.refs = []; void this.referencias(); }
          else if (id != null) { if (marcado.has(id)) marcado.delete(id); else marcado.add(id); }
          this.desenhar();
        }));
        caixa.append(linha);
      }
    } catch (e) { if (pedido === this.pedidoLista && aba === this.aba) caixa.textContent = e instanceof Error ? e.message : 'Falhou.'; }
  }

  private padrao(caixa: HTMLElement): void {
    if (!this.base) { caixa.append(text('Escolha a fala em Lip syncs. O padrão é do nicho dela.', 'opacity:.7;padding:8px;')); return; }
    const topo = el('div', 'display:flex;gap:8px;align-items:center;padding:6px 8px;');
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'video/mp4,video/quicktime,video/webm';
    input.hidden = true;
    input.onchange = () => { const arquivo = input.files?.[0]; if (arquivo) void this.ensinar(arquivo); };
    topo.append(text(this.base.criativo?.codigo || String(this.base.id), 'flex:1;opacity:.7;'), botao('Ensinar um vídeo', () => input.click()), input);
    caixa.append(topo);
    for (const r of this.refs) {
      const linha = el('div', 'display:flex;gap:8px;align-items:center;padding:6px 8px;');
      const txt = el('div', 'flex:1;min-width:0;');
      const origem = r.origem === 'aprendida' ? 'Aprendido' : r.origem === 'computador' ? 'Agora' : 'Swipe';
      txt.append(text(`${origem} · ${r.nome || r.ref || ''}`, 'display:block;font-weight:600;'), text(r.estado === 'decupando' ? 'Decupando o ritmo.' : (r.frase || r.erro || ''), 'display:block;opacity:.7;'));
      linha.append(txt);
      if (r.origem !== 'painel' && r.ref && this.base) {
        const ref = r.ref;
        linha.append(botao('Tirar', () => { void this.tirar(ref); }));
      }
      caixa.append(linha);
    }
  }

  private async referencias(): Promise<void> {
    if (!this.base) return;
    try {
      const dados = await api.get<{ itens?: RefItem[] }>(`projects/${this.projeto()}/referencias?lipsync_id=${this.base.id}`);
      this.refs = dados.itens ?? [];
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

  private async gerar(): Promise<void> {
    if (!this.base) return;
    this.erro = '';
    this.passo = 'Pedindo a edição';
    this.desenhar();
    try {
      const pedido = await api.post<{ id: number; pronta?: boolean; etapa?: string; erro?: string; rotulo?: string; detalhe?: string; status?: number }>(`projects/${this.projeto()}/montagens`, {
        lipsync_id: this.base.id, midias: [...this.midias], sons: [...this.sons], acervo: true,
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

function el(tag: string, css: string): HTMLElement {
  const n = document.createElement(tag);
  n.style.cssText = css;
  return n;
}

function text(valor: string, css: string): HTMLElement {
  const n = el('span', css);
  n.textContent = valor;
  return n;
}

function botao(rotulo: string, aoClicar: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = rotulo;
  b.style.cssText = 'font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:6px;padding:4px 8px;cursor:pointer;';
  b.onclick = aoClicar;
  return b;
}
