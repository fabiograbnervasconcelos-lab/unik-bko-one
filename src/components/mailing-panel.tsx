"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type SessionUser = {
  id: string;
  name: string;
  username: string;
  role: "master" | "admin" | "vendedor";
};

type Lead = {
  id: string;
  name: string;
  phone: string;
  document?: string;
  email?: string;
  address?: string;
  plan?: string;
  city?: string;
  state?: string;
  zip?: string;
  queue:
    | "transferir"
    | "tratando"
    | "sem_interesse"
    | "sem_resposta"
    | "vendido"
    | "ja_contratou_nio";
  source: string;
  saleType?: string;
  papId?: string;
  assignedTo?: string | null;
  treatingSince?: string | null;
  saleDate?: string;
  part1?: Record<string, string>;
  part2?: Record<string, string>;
  planData?: Record<string, string>;
};

type Counts = {
  transferir: number;
  tratando: number;
  sem_interesse: number;
  sem_resposta: number;
  vendido: number;
  ja_contratou_nio: number;
  staleTreating: number;
  total: number;
};

type Seller = {
  id: string;
  name: string;
  username: string;
  role: string;
  transferBlocked?: boolean;
  staleTreating?: number;
};

export function MailingPanel() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [boot, setBoot] = useState(true);
  const [username, setUsername] = useState("fabio");
  const [messageTone, setMessageTone] = useState<"ok" | "error">("ok");
  const [pendingForceTransfer, setPendingForceTransfer] = useState<{
    ids: string[];
    sellerId: string;
    reason: string;
    staleCount?: number;
  } | null>(null);
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [queue, setQueue] = useState<string>("transferir");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [sellerId, setSellerId] = useState("");
  /** Master/admin: filtrar leads pela fila deste vendedor (null = todos). */
  const [viewSellerId, setViewSellerId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [dateFrom, setDateFrom] = useState("16/10/2026");
  const [dateTo, setDateTo] = useState("16/10/2026");
  const [saleType, setSaleType] = useState<"interesse" | "venda">("interesse");
  const [papEmail, setPapEmail] = useState("");
  const [papPassword, setPapPassword] = useState("");
  const [scrapeMsg, setScrapeMsg] = useState("");
  const [scrapeLogs, setScrapeLogs] = useState<string[]>([]);
  const [scrapeRunning, setScrapeRunning] = useState(false);
  const [scrapeState, setScrapeState] = useState<string>("idle");
  const [liveShotAt, setLiveShotAt] = useState<string | null>(null);
  const [liveShotLabel, setLiveShotLabel] = useState<string | null>(null);
  const [liveShotUrl, setLiveShotUrl] = useState<string | null>(null);
  const logBoxRef = useRef<HTMLPreElement | null>(null);
  const [manual, setManual] = useState({ name: "", phone: "", document: "", notes: "" });
  const [newUser, setNewUser] = useState({
    name: "",
    username: "",
    password: "",
    role: "vendedor",
  });
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  /** Nova senha digitada por userId (somente master). */
  const [passwordEdits, setPasswordEdits] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  async function refreshMe() {
    const res = await fetch("/api/mailing/me", { cache: "no-store" });
    if (!res.ok) {
      setUser(null);
      return null;
    }
    const data = await res.json();
    setUser(data.user);
    setCounts(data.counts);
    return data.user as SessionUser;
  }

  async function refreshLeads(
    activeQueue = queue,
    activeSearch = search,
    activeSellerView: string | null = viewSellerId,
  ) {
    const params = new URLSearchParams({
      queue: activeQueue,
      search: activeSearch,
    });
    if (activeSellerView) params.set("sellerId", activeSellerView);
    const res = await fetch(`/api/mailing/leads?${params}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setLeads(data.leads || []);
    setCounts(data.counts || null);
    setSellers(data.sellers || []);
    if (!sellerId && data.sellers?.[0]?.id) setSellerId(data.sellers[0].id);
  }

  function openSellerQueue(seller: {
    id: string;
    name: string;
    username?: string;
    role?: string;
  }) {
    // Só filas de vendedor — master/admin usam o painel geral.
    if (seller.role && seller.role !== "vendedor") {
      return;
    }
    setViewSellerId(seller.id);
    // Destino da transferência = outro vendedor (não o que estamos inspecionando)
    const other =
      sellers.find((s) => s.id !== seller.id) ||
      users.find(
        (u) =>
          String(u.role) === "vendedor" &&
          String(u.id) !== seller.id &&
          u.active !== false,
      );
    if (other) setSellerId(String(other.id));
    setQueue("tratando");
    setSelected([]);
    setMessage(
      `Fila de ${seller.name} — veja as filas dele e transfira leads (um ou vários) para outro vendedor. «Ver todos» volta.`,
    );
    void refreshLeads("tratando", search, seller.id);
  }

  function clearSellerView() {
    setViewSellerId(null);
    setQueue("transferir");
    setSelected([]);
    setMessage("");
    void refreshLeads("transferir", search, null);
  }

  async function refreshUsers() {
    const res = await fetch("/api/mailing/users", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setUsers(data.users || []);
  }

  async function refreshScrapeDefaults() {
    const res = await fetch("/api/mailing/scrape", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (data.defaults?.dateFrom) setDateFrom(data.defaults.dateFrom);
    if (data.defaults?.dateTo) setDateTo(data.defaults.dateTo);
    if (data.defaults?.saleType === "venda" || data.defaults?.saleType === "interesse") {
      setSaleType(data.defaults.saleType);
    }
    if (data.papUser) setPapEmail(data.papUser);
    if (data.progress?.message) setScrapeMsg(data.progress.message);
    if (Array.isArray(data.progress?.logs)) setScrapeLogs(data.progress.logs);
    if (data.progress?.state) setScrapeState(data.progress.state);
    if (data.progress?.liveShotAt) {
      setLiveShotAt(data.progress.liveShotAt);
      setLiveShotLabel(data.progress.liveShotLabel || null);
      setLiveShotUrl(`/api/mailing/live-shot?t=${encodeURIComponent(data.progress.liveShotAt)}`);
    }
    if (data.running || data.progress?.state === "running") setScrapeRunning(true);
  }

  useEffect(() => {
    (async () => {
      const u = await refreshMe();
      if (u) {
        await refreshLeads();
        await refreshScrapeDefaults();
        if (u.role === "master" || u.role === "admin") await refreshUsers();
      } else {
        // keep example dates editable as requested
        setDateFrom("16/10/2026");
        setDateTo("16/10/2026");
      }
      setBoot(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll do log ao vivo enquanto a busca PAP estiver rodando
  useEffect(() => {
    if (!user || !scrapeRunning) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await fetch("/api/mailing/scrape", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (Array.isArray(data.progress?.logs)) setScrapeLogs(data.progress.logs);
        if (data.progress?.message) setScrapeMsg(data.progress.message);
        if (data.progress?.state) setScrapeState(data.progress.state);
        if (data.progress?.liveShotAt) {
          setLiveShotAt(data.progress.liveShotAt);
          setLiveShotLabel(data.progress.liveShotLabel || null);
          setLiveShotUrl(`/api/mailing/live-shot?t=${encodeURIComponent(data.progress.liveShotAt)}`);
        }
        const stillRunning = Boolean(data.running) || data.progress?.state === "running";
        if (!stillRunning) {
          setScrapeRunning(false);
          if (data.progress?.state === "done" || data.progress?.state === "cancelled") {
            setQueue("transferir");
            await refreshLeads("transferir");
          }
        }
      } catch {
        // ignore transient poll errors
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 900);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, scrapeRunning]);

  useEffect(() => {
    const el = logBoxRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [scrapeLogs]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    const res = await fetch("/api/mailing/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      setLoginError(data.error || "Falha no login");
      return;
    }
    setUser(data.user);
    setPassword("");
    await refreshLeads();
    await refreshScrapeDefaults();
    if (data.user.role === "master" || data.user.role === "admin") await refreshUsers();
  }

  async function handleLogout() {
    await fetch("/api/mailing/logout", { method: "POST" });
    setUser(null);
    setLeads([]);
  }

  function toggleSelect(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function selectAllVisible() {
    setSelected(leads.map((l) => l.id));
  }

  function clearSelection() {
    setSelected([]);
  }

  /** Seleciona até `count` leads aleatórios da lista visível (para transferir). */
  function selectRandom(count: number) {
    const ids = leads.map((l) => l.id);
    if (!ids.length) {
      setSelected([]);
      return;
    }
    const pool = [...ids];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i]!;
      pool[i] = pool[j]!;
      pool[j] = tmp;
    }
    const picked = pool.slice(0, Math.min(count, pool.length));
    setSelected(picked);
    setMessage(
      `Selecionados ${picked.length} lead(s) aleatório(s) — escolha o vendedor e clique Transferir.`,
    );
  }

  async function excludeSelected() {
    if (!selected.length) return;
    const ok = window.confirm(
      `Excluir permanentemente ${selected.length} lead(s) selecionado(s)? Essa ação não pode ser desfeita.`,
    );
    if (!ok) return;
    setMessage("");
    const res = await fetch("/api/mailing/leads", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ leadIds: selected }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMessage(data.error || "Falha ao excluir leads.");
      return;
    }
    setMessage(`Excluídos: ${data.removed ?? selected.length}`);
    setSelected([]);
    await refreshLeads();
    await refreshMe();
  }

  async function transfer(
    ids: string[],
    opts?: { force?: boolean; sellerId?: string; reassign?: boolean },
  ) {
    setMessage("");
    setMessageTone("ok");
    if (!opts?.force) setPendingForceTransfer(null);
    const targetSeller = opts?.sellerId || sellerId;
    const reassign = Boolean(opts?.reassign ?? viewSellerId);
    if (viewSellerId && targetSeller === viewSellerId) {
      setMessageTone("error");
      setMessage("Escolha outro vendedor de destino — não dá para transferir para o mesmo.");
      return;
    }
    const res = await fetch("/api/mailing/transfer", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        leadIds: ids,
        sellerId: targetSeller,
        force: Boolean(opts?.force),
        reassign,
      }),
    });
    const data = await res.json();
    if (res.status === 409 && data.blocked) {
      setMessageTone("error");
      setMessage(
        data.error ||
          "Transferência bloqueada: vendedor com clientes em tratando há mais de 24h.",
      );
      if (data.canForce !== false) {
        setPendingForceTransfer({
          ids,
          sellerId: targetSeller,
          reason: String(data.error || ""),
          staleCount: data.blocked?.staleCount,
        });
      }
      return;
    }
    if (!res.ok) {
      setMessageTone("error");
      setMessage(data.error || "Falha na transferência");
      return;
    }
    if (!data.count) {
      setMessageTone("error");
      setMessage(
        reassign
          ? "Nenhum lead transferido — marque leads deste vendedor e escolha outro destino."
          : "Nenhum lead transferido — selecione contatos da fila Transferir (ainda não atribuídos).",
      );
      return;
    }
    setPendingForceTransfer(null);
    setMessageTone("ok");
    const bits = [`Transferidos: ${data.count}`];
    if (data.reassigned) bits.push(`${data.reassigned} reatribuído(s)`);
    if (data.assigned) bits.push(`${data.assigned} da pool`);
    if (data.forced) bits.push("forçado — destino tinha fila >24h");
    setMessage(bits.join(" · "));
    setSelected([]);
    await refreshLeads(queue, search, viewSellerId);
  }

  async function moveQueue(leadId: string, next: Lead["queue"]) {
    const res = await fetch("/api/mailing/leads", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ leadId, queue: next }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error || "Falha ao mover");
      return;
    }
    await refreshLeads();
  }

  async function runScrape() {
    setScrapeMsg("Iniciando busca humana no PAP…");
    setScrapeLogs([]);
    setScrapeState("running");
    setScrapeRunning(true);
    setMessage("");
    startTransition(async () => {
      const res = await fetch("/api/mailing/scrape", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          dateFrom,
          dateTo,
          saleType,
          // Só envia login PAP se parecer e-mail (não misturar com usuário mailing)
          papEmail: papEmail.includes("@") ? papEmail.trim() : undefined,
          papPassword: papPassword || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setScrapeRunning(false);
        setScrapeState("error");
        setScrapeMsg(data.error || data.progress?.message || "Erro na busca");
        if (Array.isArray(data.progress?.logs)) setScrapeLogs(data.progress.logs);
        return;
      }
      // 202 Accepted — job em background; o poll atualiza o log ao vivo
      setPapPassword("");
      if (Array.isArray(data.progress?.logs)) setScrapeLogs(data.progress.logs);
      setScrapeMsg(data.progress?.message || "Busca iniciada — acompanhe o log ao vivo.");
      setScrapeRunning(true);
    });
  }

  async function stopScrape() {
    setScrapeMsg("Parando busca…");
    try {
      const res = await fetch("/api/mailing/scrape", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "stop" }),
      });
      const data = await res.json();
      if (Array.isArray(data.progress?.logs)) setScrapeLogs(data.progress.logs);
      setScrapeMsg(
        data.message ||
          data.progress?.message ||
          "Parada solicitada. Ajuste data/tipo e busque de novo.",
      );
      // Mantém poll até o job marcar cancelled/idle
      setScrapeRunning(true);
    } catch {
      setScrapeMsg("Falha ao solicitar parada.");
    }
  }

  async function uploadExcel(file: File) {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/mailing/excel", { method: "POST", body: form });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error || "Falha no Excel");
      return;
    }
    setMessage(`Excel: ${data.imported} importados, ${data.skipped} ignorados`);
    await refreshLeads("transferir");
    setQueue("transferir");
  }

  async function saveManual(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/mailing/manual", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(manual),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error || "Falha no cadastro manual");
      return;
    }
    setManual({ name: "", phone: "", document: "", notes: "" });
    setMessage(`Lead manual: ${data.lead?.name}`);
    await refreshLeads("transferir");
    setQueue("transferir");
  }

  async function createSeller(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/mailing/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(newUser),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error || "Falha ao criar usuário");
      return;
    }
    setNewUser({ name: "", username: "", password: "", role: "vendedor" });
    setMessage(`Usuário criado: ${data.user?.username}`);
    await refreshUsers();
    await refreshLeads();
  }

  async function changeUserPassword(userId: string, username: string) {
    const password = (passwordEdits[userId] || "").trim();
    if (password.length < 4) {
      setMessage("Informe a nova senha (mínimo 4 caracteres).");
      return;
    }
    const res = await fetch("/api/mailing/users", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMessage(data.error || "Falha ao trocar senha.");
      return;
    }
    setPasswordEdits((prev) => {
      const next = { ...prev };
      delete next[userId];
      return next;
    });
    setMessage(`Senha de ${username} atualizada.`);
    await refreshUsers();
  }

  if (boot) {
    return (
      <div className="mailing-shell flex min-h-screen items-center justify-center">
        <p className="text-white/80">Carregando…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mailing-shell flex min-h-screen items-center justify-center px-4">
        <form
          onSubmit={handleLogin}
          className="mailing-panel w-full max-w-md space-y-5 p-8"
        >
          <div className="flex flex-col items-center gap-3 text-center">
            <Image
              src="/logo-one-telecom.jpg"
              alt="ONE TELECOM"
              width={220}
              height={80}
              className="h-auto w-[220px] rounded"
              priority
            />
            <h1 className="mailing-title text-2xl">Mailing One Telecom</h1>
            <p className="text-sm text-white/70">Distribuição de interesses PAP</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="user">Usuário</Label>
            <Input
              id="user"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pass">Senha</Label>
            <Input
              id="pass"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>
          {loginError ? <p className="text-sm text-red-300">{loginError}</p> : null}
          <Button type="submit" className="mailing-cta w-full">
            Entrar
          </Button>
        </form>
      </div>
    );
  }

  const isManager = user.role === "master" || user.role === "admin";

  return (
    <div className="mailing-shell min-h-screen">
      <header className="mailing-header flex flex-wrap items-center justify-between gap-4 px-4 py-4 md:px-8">
        <div className="flex items-center gap-4">
          <Image
            src="/logo-one-telecom.jpg"
            alt="ONE TELECOM"
            width={160}
            height={56}
            className="h-12 w-auto rounded"
          />
          <div>
            <p className="mailing-title text-lg md:text-xl">Mailing One Telecom</p>
            <p className="text-xs text-white/60">
              {user.name} · {user.role}
            </p>
          </div>
        </div>
        <Button variant="outline" onClick={handleLogout}>
          Sair
        </Button>
      </header>

      <main className="mx-auto grid max-w-7xl gap-6 px-4 py-6 md:px-8">
        {message ? (
          <div
            className={`mailing-panel space-y-2 px-4 py-3 text-sm ${
              messageTone === "error" ? "text-red-200" : "text-emerald-200"
            }`}
          >
            <p>{message}</p>
            {pendingForceTransfer ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-red-100/80">
                  {pendingForceTransfer.staleCount
                    ? `${pendingForceTransfer.staleCount} lead(s) em tratando há +24h.`
                    : null}{" "}
                  Master/admin pode forçar a transferência.
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={pending}
                  onClick={() =>
                    void transfer(pendingForceTransfer.ids, {
                      force: true,
                      reassign: Boolean(viewSellerId),
                      sellerId: pendingForceTransfer.sellerId,
                    })
                  }
                >
                  Transferir mesmo assim
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPendingForceTransfer(null)}
                >
                  Cancelar
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}

        {isManager ? (
          <section className="mailing-panel space-y-4 p-5">
            <h2 className="mailing-title text-lg">Buscar no PAP</h2>
            <p className="text-sm text-white/65">
              Escolha Tipo (Interesse ou Venda) e o período. Em Venda, só entra status{" "}
              <strong className="font-medium text-white/85">Aguardando tratamento</strong> — dados
              saem da lista (sem clicar em Avançar). Interesse segue a regra atual.
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="saleType">Tipo</Label>
                <select
                  id="saleType"
                  className="mailing-select"
                  value={saleType}
                  onChange={(e) =>
                    setSaleType(e.target.value === "venda" ? "venda" : "interesse")
                  }
                >
                  <option value="interesse">Interesse</option>
                  <option value="venda">Venda</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label>Regra do status</Label>
                <p className="rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70">
                  {saleType === "venda"
                    ? "Só AGUARDANDO TRATAMENTO · sem Avançar/Detalhar"
                    : "Interesse (Minhas Pendências) · regra existente"}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="dateFrom">De (dd/mm/aaaa)</Label>
                <Input
                  id="dateFrom"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  placeholder="16/10/2026"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="dateTo">Até (dd/mm/aaaa)</Label>
                <Input
                  id="dateTo"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  placeholder="16/10/2026"
                />
              </div>
              <p className="text-xs text-white/50 md:col-span-2">
                Períodos com vários dias rodam <strong className="text-white/75">dia a dia</strong>{" "}
                (ex.: 01/09→01/09, grava, 02/09→02/09…) — mais rápido e evita o limite ~500 do PAP.
                Cada lead importa <strong className="text-white/75">CPF</strong> e{" "}
                <strong className="text-white/75">e-mail</strong>.
              </p>
              <div className="space-y-2">
                <Label htmlFor="papEmail">Login PAP (opcional)</Label>
                <Input
                  id="papEmail"
                  value={papEmail}
                  onChange={(e) => setPapEmail(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="papPass">Senha PAP (opcional)</Label>
                <Input
                  id="papPass"
                  type="password"
                  value={papPassword}
                  onChange={(e) => setPapPassword(e.target.value)}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                className="mailing-cta"
                disabled={pending || scrapeRunning}
                onClick={runScrape}
              >
                {scrapeRunning ? "Buscando no PAP…" : "Buscar no PAP"}
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="mailing-stop-btn"
                disabled={pending || !scrapeRunning}
                onClick={stopScrape}
                title={
                  scrapeRunning
                    ? "Interrompe a busca no PAP agora"
                    : "Disponível enquanto a busca estiver rodando"
                }
              >
                Parar busca
              </Button>
              {scrapeRunning ? (
                <span className="self-center text-xs uppercase tracking-wider text-emerald-300">
                  Log ao vivo · {scrapeState} — use Parar se travar no login
                </span>
              ) : null}
            </div>
            {scrapeRunning ? (
              <div className="mailing-stop-bar" role="status">
                <div className="mailing-stop-bar-text">
                  Busca em andamento
                  {scrapeState ? ` · ${scrapeState}` : ""}
                  {liveShotLabel ? ` · ${liveShotLabel}` : ""}
                </div>
                <Button
                  type="button"
                  variant="destructive"
                  className="mailing-stop-btn mailing-stop-btn-lg"
                  disabled={pending}
                  onClick={stopScrape}
                >
                  Parar agora
                </Button>
              </div>
            ) : null}
            <p className="text-xs text-white/50">
              Durante a busca, altere data ou tipo e clique em <strong>Parar busca</strong>{" "}
              para interromper e depois <strong>Buscar no PAP</strong> de novo.
            </p>
            {scrapeMsg ? <p className="text-sm text-sky-200">{scrapeMsg}</p> : null}
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label>
                    Tela ao vivo do PAP
                    {liveShotLabel ? (
                      <span className="ml-2 font-normal text-white/45">· {liveShotLabel}</span>
                    ) : null}
                  </Label>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="mailing-stop-btn"
                    disabled={pending || !scrapeRunning}
                    onClick={stopScrape}
                  >
                    Parar
                  </Button>
                </div>
                <div className="mailing-live-frame">
                  {scrapeRunning ? (
                    <div className="mailing-live-stop-overlay">
                      <Button
                        type="button"
                        variant="destructive"
                        className="mailing-stop-btn mailing-stop-btn-lg"
                        disabled={pending}
                        onClick={stopScrape}
                      >
                        Parar busca
                      </Button>
                    </div>
                  ) : null}
                  {liveShotUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={liveShotAt || liveShotUrl}
                      src={liveShotUrl}
                      alt="Tela ao vivo do browser no PAP"
                      className="mailing-live-img"
                    />
                  ) : (
                    <div className="mailing-live-empty">
                      {scrapeRunning
                        ? "Aguardando primeiro print do browser…"
                        : "Inicie a busca para ver o PAP mexendo aqui."}
                    </div>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label>Log ao vivo do acesso PAP</Label>
                <pre ref={logBoxRef} className="mailing-log" aria-live="polite">
                  {scrapeLogs.length
                    ? scrapeLogs.join("\n")
                    : "Clique em Buscar no PAP para ver cada passo do login, filtros e importação…"}
                </pre>
              </div>
            </div>
          </section>
        ) : null}

        {isManager ? (
          <div className="mailing-work-layout">
            <div className="mailing-work-main space-y-6 min-w-0">
        {viewSellerId ? (
          <div className="mailing-seller-view-bar">
            <p className="text-sm text-sky-100">
              Fila de{" "}
              <strong>
                {String(
                  users.find((u) => String(u.id) === viewSellerId)?.name ||
                    sellers.find((s) => s.id === viewSellerId)?.name ||
                    "vendedor",
                )}
              </strong>
              {" — "}
              contadores e lista só deste vendedor.
            </p>
            <Button type="button" variant="secondary" size="sm" onClick={clearSellerView}>
              Ver todos
            </Button>
          </div>
        ) : (
          <div className="mailing-seller-chips">
            <span className="text-xs uppercase tracking-wider text-white/50">
              Filas dos vendedores
            </span>
            <div className="flex flex-wrap gap-2">
              {users
                .filter((u) => String(u.role) === "vendedor" && u.active !== false)
                .map((u) => {
                  const id = String(u.id);
                  const name = String(u.name);
                  const username = String(u.username);
                  return (
                    <button
                      key={id}
                      type="button"
                      className="mailing-seller-chip"
                      title={`Ver fila de ${name}`}
                      onClick={() =>
                        openSellerQueue({ id, name, username, role: "vendedor" })
                      }
                    >
                      {name}
                    </button>
                  );
                })}
            </div>
          </div>
        )}

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {(
            [
              ["transferir", "Transferir"],
              ["tratando", "Tratando"],
              ["sem_interesse", "Sem interesse"],
              ["sem_resposta", "Sem resposta"],
              ["vendido", "Vendido"],
              ["ja_contratou_nio", "Já contratou NIO"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`mailing-stat ${queue === key ? "active" : ""}`}
              onClick={() => {
                setQueue(key);
                setSelected([]);
                void refreshLeads(key, search, viewSellerId);
              }}
            >
              <span className="text-xs uppercase tracking-wider text-white/60">{label}</span>
              <span className="text-2xl font-semibold text-white">
                {counts?.[key] ?? 0}
              </span>
            </button>
          ))}
        </section>

        {isManager ? (
          <section className="mailing-panel space-y-4 p-5">
            <h2 className="mailing-title text-lg">
              {viewSellerId
                ? "Transferir desta fila para outro vendedor"
                : "Distribuir mailing"}
            </h2>
            {(counts?.staleTreating || 0) > 0 ? (
              <p className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
                {counts?.staleTreating} lead(s) em “tratando” há mais de 24h. Vendedores com
                fila travada não recebem transferência até movimentar (ou use{" "}
                <strong>Transferir mesmo assim</strong> após o bloqueio).
              </p>
            ) : null}
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[220px] flex-1 space-y-2">
                <Label>{viewSellerId ? "Transferir para" : "Vendedor"}</Label>
                <select
                  className="mailing-select"
                  value={sellerId}
                  onChange={(e) => setSellerId(e.target.value)}
                >
                  {sellers
                    .filter((s) => !viewSellerId || s.id !== viewSellerId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.username})
                        {s.transferBlocked
                          ? ` — BLOQUEADO (${s.staleTreating || 0} +24h)`
                          : ""}
                      </option>
                    ))}
                </select>
              </div>
              {!viewSellerId ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!leads.length || queue !== "transferir"}
                    onClick={() => selectRandom(10)}
                  >
                    Selecionar 10 aleatórios
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!leads.length || queue !== "transferir"}
                    onClick={() => selectRandom(20)}
                  >
                    Selecionar 20 aleatórios
                  </Button>
                </>
              ) : null}
              <Button
                disabled={!selected.length || !sellerId}
                onClick={() => void transfer(selected, { reassign: Boolean(viewSellerId) })}
              >
                Transferir selecionados ({selected.length})
              </Button>
              <Button
                variant="secondary"
                disabled={
                  !leads.length ||
                  !sellerId ||
                  (!viewSellerId && queue !== "transferir")
                }
                onClick={() =>
                  void transfer(leads.map((l) => l.id), {
                    reassign: Boolean(viewSellerId),
                  })
                }
              >
                {viewSellerId
                  ? `Transferir todos desta fila (${leads.length})`
                  : "Transferir todos da fila"}
              </Button>
            </div>
            <p className="text-xs text-white/50">
              {viewSellerId
                ? "Marque um lead (individual) ou use Transferir todos desta fila (em massa) para outro vendedor. Vale para tratando, sem resposta, etc."
                : "Na fila Transferir: use 10/20 aleatórios, escolha o vendedor e transfira de uma vez. Se o nome aparecer como BLOQUEADO, o vendedor tem clientes em tratando há +24h."}
            </p>
          </section>
        ) : null}

        <section className="mailing-panel space-y-4 p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="mailing-title text-lg">
              Leads — {queue}
              {viewSellerId
                ? ` · ${String(
                    users.find((u) => String(u.id) === viewSellerId)?.name ||
                      sellers.find((s) => s.id === viewSellerId)?.name ||
                      "vendedor",
                  )}`
                : ""}
            </h2>
            <div className="flex gap-2">
              <Input
                placeholder="Buscar nome/telefone…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-56"
              />
              <Button
                variant="outline"
                onClick={() => refreshLeads(queue, search, viewSellerId)}
              >
                Filtrar
              </Button>
            </div>
          </div>
          {isManager ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!leads.length}
                onClick={selectAllVisible}
              >
                Selecionar todos ({leads.length})
              </Button>
              {!viewSellerId ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!leads.length || queue !== "transferir"}
                    onClick={() => selectRandom(10)}
                  >
                    10 aleatórios
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!leads.length || queue !== "transferir"}
                    onClick={() => selectRandom(20)}
                  >
                    20 aleatórios
                  </Button>
                </>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!selected.length}
                onClick={clearSelection}
              >
                Limpar seleção
              </Button>
              {!viewSellerId ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={!selected.length}
                  onClick={() => void excludeSelected()}
                >
                  Excluir selecionados ({selected.length})
                </Button>
              ) : null}
              <span className="text-xs text-white/50">
                {viewSellerId
                  ? "Marque leads e use Transferir selecionados / todos acima para passar a outro vendedor."
                  : "Marque manualmente ou use selecionar todos para remover clientes que não quer mais."}
              </span>
            </div>
          ) : null}
          <div className="overflow-x-auto">
            <table className="mailing-table w-full text-left text-sm">
              <thead>
                <tr>
                  {isManager ? (
                    <th className="w-10">
                      <input
                        type="checkbox"
                        aria-label="Selecionar todos"
                        checked={Boolean(leads.length) && selected.length === leads.length}
                        onChange={(e) => {
                          if (e.target.checked) selectAllVisible();
                          else clearSelection();
                        }}
                      />
                    </th>
                  ) : null}
                  <th>Tipo</th>
                  <th>Pedido</th>
                  <th>Nome</th>
                  <th>Telefone</th>
                  <th>CPF</th>
                  <th>E-mail</th>
                  <th>Endereço</th>
                  <th>Nº</th>
                  <th>Bairro</th>
                  <th>Cidade</th>
                  <th>Status</th>
                  <th>Plano</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((lead) => {
                  const rua =
                    lead.part2?.endereco ||
                    lead.address ||
                    "—";
                  const numero = lead.part2?.numero || "—";
                  const bairro = lead.part2?.bairro || "—";
                  const cidade =
                    lead.part2?.cidade ||
                    lead.city ||
                    "—";
                  return (
                  <tr key={lead.id}>
                    {isManager ? (
                      <td>
                        <input
                          type="checkbox"
                          checked={selected.includes(lead.id)}
                          onChange={() => toggleSelect(lead.id)}
                        />
                      </td>
                    ) : null}
                    <td className="uppercase text-sky-200">
                      {lead.saleType || "interesse"}
                    </td>
                    <td className="font-mono text-xs text-white/90">
                      {lead.part1?.numeroPedido || lead.papId || "—"}
                    </td>
                    <td>
                      <div className="font-medium text-white">{lead.name}</div>
                    </td>
                    <td>{lead.phone}</td>
                    <td className="whitespace-nowrap font-mono text-xs text-white/85">
                      {lead.document || lead.part1?.cpf || "—"}
                    </td>
                    <td className="max-w-[180px] text-xs text-sky-100/90 break-all">
                      {lead.email || lead.part1?.email || "—"}
                    </td>
                    <td className="max-w-[200px] text-xs text-white/85">{rua}</td>
                    <td className="whitespace-nowrap text-xs text-white/85">
                      {numero}
                    </td>
                    <td className="max-w-[140px] text-xs text-white/85">{bairro}</td>
                    <td className="whitespace-nowrap text-xs text-white/85">
                      {cidade}
                      {lead.part2?.uf || lead.state
                        ? `/${lead.part2?.uf || lead.state}`
                        : ""}
                    </td>
                    <td>{lead.part1?.status || "—"}</td>
                    <td>{lead.plan || lead.planData?.plano || "—"}</td>
                    <td className="space-x-1 whitespace-nowrap">
                      {user.role === "vendedor" || isManager ? (
                        <>
                          {lead.queue === "tratando" || lead.queue === "transferir" ? (
                            <>
                              <Button
                                size="xs"
                                variant="secondary"
                                onClick={() => moveQueue(lead.id, "sem_interesse")}
                              >
                                Sem interesse
                              </Button>
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => moveQueue(lead.id, "sem_resposta")}
                              >
                                Sem resposta
                              </Button>
                              <Button
                                size="xs"
                                className="mailing-cta"
                                onClick={() => moveQueue(lead.id, "vendido")}
                              >
                                Vendido
                              </Button>
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => moveQueue(lead.id, "ja_contratou_nio")}
                                title="Já contratou com a NIO"
                              >
                                Já contratou NIO
                              </Button>
                            </>
                          ) : null}
                          {lead.queue === "transferir" && user.role === "vendedor" ? (
                            <Button
                              size="xs"
                              onClick={() => moveQueue(lead.id, "tratando")}
                            >
                              Tratar
                            </Button>
                          ) : null}
                          {(lead.queue === "sem_interesse" ||
                            lead.queue === "sem_resposta" ||
                            lead.queue === "vendido" ||
                            lead.queue === "ja_contratou_nio") &&
                          (user.role === "vendedor" || isManager) ? (
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() => moveQueue(lead.id, "tratando")}
                              title="Reabre o contato na fila Tratando"
                            >
                              Voltar a tratando
                            </Button>
                          ) : null}
                          {isManager && lead.queue !== "transferir" ? (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() => moveQueue(lead.id, "transferir")}
                            >
                              Voltar fila
                            </Button>
                          ) : null}
                        </>
                      ) : null}
                    </td>
                  </tr>
                  );
                })}
                {!leads.length ? (
                  <tr>
                    <td
                      colSpan={isManager ? 14 : 13}
                      className="py-8 text-center text-white/50"
                    >
                      Nenhum lead nesta fila.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
            </div>
            <aside className="mailing-admin-dock">
              <div className="mailing-admin-dock-inner space-y-4">

<section className="mailing-panel space-y-4 p-5">
              <h2 className="mailing-title text-lg">Usuários</h2>
              <form onSubmit={createSeller} className="mailing-user-create">
                <Input
                  placeholder="Nome"
                  value={newUser.name}
                  onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                  required
                />
                <Input
                  placeholder="Login"
                  value={newUser.username}
                  onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                  required
                />
                <Input
                  placeholder="Senha"
                  type="password"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  required
                />
                <select
                  className="mailing-select"
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                >
                  <option value="vendedor">Vendedor</option>
                  <option value="admin">Administrador</option>
                </select>
                <Button type="submit">Criar</Button>
              </form>
              <p className="text-xs text-white/55">
                Clique no <strong className="text-sky-200">nome do vendedor</strong> para ver
                as filas dele e transferir leads (individual ou em massa) para outro.
              </p>
              {user.role === "master" ? (
                <p className="text-xs text-white/55">
                  Master: informe a nova senha na linha do vendedor e clique em{" "}
                  <strong className="text-white/80">Trocar senha</strong>.
                </p>
              ) : null}
              <div className="overflow-x-auto">
                <table className="mailing-table w-full text-sm">
                  <thead>
                    <tr>
                      <th>Nome</th>
                      <th>Login</th>
                      <th>Perfil</th>
                      <th>Ativo</th>
                      {user.role === "master" ? <th>Nova senha</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => {
                      const id = String(u.id);
                      const role = String(u.role);
                      const username = String(u.username);
                      const name = String(u.name);
                      const canReset = user.role === "master" && role !== "master";
                      const canOpenQueue = role === "vendedor";
                      const isActiveView = viewSellerId === id;
                      return (
                        <tr
                          key={id}
                          className={isActiveView ? "mailing-seller-row-active" : undefined}
                          onClick={
                            canOpenQueue
                              ? () =>
                                  openSellerQueue({
                                    id,
                                    name,
                                    username,
                                    role,
                                  })
                              : undefined
                          }
                          style={canOpenQueue ? { cursor: "pointer" } : undefined}
                          title={canOpenQueue ? `Ver fila de ${name}` : undefined}
                        >
                          <td>
                            {canOpenQueue ? (
                              <button
                                type="button"
                                className="mailing-seller-link"
                                title={`Ver fila de ${name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openSellerQueue({
                                    id,
                                    name,
                                    username,
                                    role,
                                  });
                                }}
                              >
                                {name}
                              </button>
                            ) : (
                              name
                            )}
                          </td>
                          <td>{username}</td>
                          <td>{role}</td>
                          <td>{u.active ? "sim" : "não"}</td>
                          {user.role === "master" ? (
                            <td onClick={(e) => e.stopPropagation()}>
                              {canReset ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <Input
                                    type="password"
                                    placeholder="Nova senha"
                                    className="h-8 w-36"
                                    value={passwordEdits[id] || ""}
                                    onChange={(e) =>
                                      setPasswordEdits((prev) => ({
                                        ...prev,
                                        [id]: e.target.value,
                                      }))
                                    }
                                    autoComplete="new-password"
                                  />
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="secondary"
                                    disabled={
                                      pending ||
                                      !(passwordEdits[id] || "").trim()
                                    }
                                    onClick={() =>
                                      void changeUserPassword(id, username)
                                    }
                                  >
                                    Trocar senha
                                  </Button>
                                </div>
                              ) : (
                                <span className="text-xs text-white/40">—</span>
                              )}
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

<section className="mailing-panel space-y-4 p-5">
              <h2 className="mailing-title text-lg">Mailing externo (Excel)</h2>
              <p className="text-sm text-white/65">
                Obrigatório: <strong>nome</strong> e <strong>telefone</strong>. Baixe o modelo.
              </p>
              <div className="flex flex-wrap gap-3">
                <a href="/api/mailing/excel" className="mailing-link-btn">
                  Baixar modelo
                </a>
                <label className="mailing-link-btn cursor-pointer">
                  Enviar Excel
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void uploadExcel(f);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            </section>

<section className="mailing-panel space-y-4 p-5">
              <h2 className="mailing-title text-lg">Cadastro manual</h2>
              <form onSubmit={saveManual} className="grid gap-3">
                <Input
                  placeholder="Nome *"
                  value={manual.name}
                  onChange={(e) => setManual({ ...manual, name: e.target.value })}
                  required
                />
                <Input
                  placeholder="Telefone *"
                  value={manual.phone}
                  onChange={(e) => setManual({ ...manual, phone: e.target.value })}
                  required
                />
                <Input
                  placeholder="CPF (opcional)"
                  value={manual.document}
                  onChange={(e) => setManual({ ...manual, document: e.target.value })}
                />
                <Textarea
                  placeholder="Observações"
                  value={manual.notes}
                  onChange={(e) => setManual({ ...manual, notes: e.target.value })}
                />
                <Button type="submit" className="mailing-cta">
                  Adicionar à fila transferir
                </Button>
              </form>
            </section>
</div>
            </aside>
          </div>
        ) : (
          <>
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {(
            [
              ["transferir", "Transferir"],
              ["tratando", "Tratando"],
              ["sem_interesse", "Sem interesse"],
              ["sem_resposta", "Sem resposta"],
              ["vendido", "Vendido"],
              ["ja_contratou_nio", "Já contratou NIO"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`mailing-stat ${queue === key ? "active" : ""}`}
              onClick={() => {
                setQueue(key);
                setSelected([]);
                void refreshLeads(key, search);
              }}
            >
              <span className="text-xs uppercase tracking-wider text-white/60">{label}</span>
              <span className="text-2xl font-semibold text-white">
                {counts?.[key] ?? 0}
              </span>
            </button>
          ))}
        </section>

        {isManager ? (
          <section className="mailing-panel space-y-4 p-5">
            <h2 className="mailing-title text-lg">Distribuir mailing</h2>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[220px] flex-1 space-y-2">
                <Label>Vendedor</Label>
                <select
                  className="mailing-select"
                  value={sellerId}
                  onChange={(e) => setSellerId(e.target.value)}
                >
                  {sellers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.username})
                    </option>
                  ))}
                </select>
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={!leads.length || queue !== "transferir"}
                onClick={() => selectRandom(10)}
              >
                Selecionar 10 aleatórios
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!leads.length || queue !== "transferir"}
                onClick={() => selectRandom(20)}
              >
                Selecionar 20 aleatórios
              </Button>
              <Button
                disabled={!selected.length || !sellerId}
                onClick={() => transfer(selected)}
              >
                Transferir selecionados ({selected.length})
              </Button>
              <Button
                variant="secondary"
                disabled={!leads.length || !sellerId || queue !== "transferir"}
                onClick={() => transfer(leads.map((l) => l.id))}
              >
                Transferir todos da fila
              </Button>
            </div>
            <p className="text-xs text-white/50">
              Na fila Transferir: use 10/20 aleatórios, escolha o vendedor e transfira de uma vez.
            </p>
          </section>
        ) : null}

        <section className="mailing-panel space-y-4 p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="mailing-title text-lg">Leads — {queue}</h2>
            <div className="flex gap-2">
              <Input
                placeholder="Buscar nome/telefone…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-56"
              />
              <Button
                variant="outline"
                onClick={() => refreshLeads(queue, search)}
              >
                Filtrar
              </Button>
            </div>
          </div>
          {isManager ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!leads.length}
                onClick={selectAllVisible}
              >
                Selecionar todos ({leads.length})
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!leads.length || queue !== "transferir"}
                onClick={() => selectRandom(10)}
              >
                10 aleatórios
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!leads.length || queue !== "transferir"}
                onClick={() => selectRandom(20)}
              >
                20 aleatórios
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!selected.length}
                onClick={clearSelection}
              >
                Limpar seleção
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={!selected.length}
                onClick={() => void excludeSelected()}
              >
                Excluir selecionados ({selected.length})
              </Button>
              <span className="text-xs text-white/50">
                Marque manualmente ou use selecionar todos para remover clientes que não quer mais.
              </span>
            </div>
          ) : null}
          <div className="overflow-x-auto">
            <table className="mailing-table w-full text-left text-sm">
              <thead>
                <tr>
                  {isManager ? (
                    <th className="w-10">
                      <input
                        type="checkbox"
                        aria-label="Selecionar todos"
                        checked={Boolean(leads.length) && selected.length === leads.length}
                        onChange={(e) => {
                          if (e.target.checked) selectAllVisible();
                          else clearSelection();
                        }}
                      />
                    </th>
                  ) : null}
                  <th>Tipo</th>
                  <th>Pedido</th>
                  <th>Nome</th>
                  <th>Telefone</th>
                  <th>CPF</th>
                  <th>E-mail</th>
                  <th>Endereço</th>
                  <th>Nº</th>
                  <th>Bairro</th>
                  <th>Cidade</th>
                  <th>Status</th>
                  <th>Plano</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((lead) => {
                  const rua =
                    lead.part2?.endereco ||
                    lead.address ||
                    "—";
                  const numero = lead.part2?.numero || "—";
                  const bairro = lead.part2?.bairro || "—";
                  const cidade =
                    lead.part2?.cidade ||
                    lead.city ||
                    "—";
                  return (
                  <tr key={lead.id}>
                    {isManager ? (
                      <td>
                        <input
                          type="checkbox"
                          checked={selected.includes(lead.id)}
                          onChange={() => toggleSelect(lead.id)}
                        />
                      </td>
                    ) : null}
                    <td className="uppercase text-sky-200">
                      {lead.saleType || "interesse"}
                    </td>
                    <td className="font-mono text-xs text-white/90">
                      {lead.part1?.numeroPedido || lead.papId || "—"}
                    </td>
                    <td>
                      <div className="font-medium text-white">{lead.name}</div>
                    </td>
                    <td>{lead.phone}</td>
                    <td className="whitespace-nowrap font-mono text-xs text-white/85">
                      {lead.document || lead.part1?.cpf || "—"}
                    </td>
                    <td className="max-w-[180px] text-xs text-sky-100/90 break-all">
                      {lead.email || lead.part1?.email || "—"}
                    </td>
                    <td className="max-w-[200px] text-xs text-white/85">{rua}</td>
                    <td className="whitespace-nowrap text-xs text-white/85">
                      {numero}
                    </td>
                    <td className="max-w-[140px] text-xs text-white/85">{bairro}</td>
                    <td className="whitespace-nowrap text-xs text-white/85">
                      {cidade}
                      {lead.part2?.uf || lead.state
                        ? `/${lead.part2?.uf || lead.state}`
                        : ""}
                    </td>
                    <td>{lead.part1?.status || "—"}</td>
                    <td>{lead.plan || lead.planData?.plano || "—"}</td>
                    <td className="space-x-1 whitespace-nowrap">
                      {user.role === "vendedor" || isManager ? (
                        <>
                          {lead.queue === "tratando" || lead.queue === "transferir" ? (
                            <>
                              <Button
                                size="xs"
                                variant="secondary"
                                onClick={() => moveQueue(lead.id, "sem_interesse")}
                              >
                                Sem interesse
                              </Button>
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => moveQueue(lead.id, "sem_resposta")}
                              >
                                Sem resposta
                              </Button>
                              <Button
                                size="xs"
                                className="mailing-cta"
                                onClick={() => moveQueue(lead.id, "vendido")}
                              >
                                Vendido
                              </Button>
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => moveQueue(lead.id, "ja_contratou_nio")}
                                title="Já contratou com a NIO"
                              >
                                Já contratou NIO
                              </Button>
                            </>
                          ) : null}
                          {lead.queue === "transferir" && user.role === "vendedor" ? (
                            <Button
                              size="xs"
                              onClick={() => moveQueue(lead.id, "tratando")}
                            >
                              Tratar
                            </Button>
                          ) : null}
                          {(lead.queue === "sem_interesse" ||
                            lead.queue === "sem_resposta" ||
                            lead.queue === "vendido" ||
                            lead.queue === "ja_contratou_nio") &&
                          (user.role === "vendedor" || isManager) ? (
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() => moveQueue(lead.id, "tratando")}
                              title="Reabre o contato na fila Tratando"
                            >
                              Voltar a tratando
                            </Button>
                          ) : null}
                          {isManager && lead.queue !== "transferir" ? (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() => moveQueue(lead.id, "transferir")}
                            >
                              Voltar fila
                            </Button>
                          ) : null}
                        </>
                      ) : null}
                    </td>
                  </tr>
                  );
                })}
                {!leads.length ? (
                  <tr>
                    <td
                      colSpan={isManager ? 14 : 13}
                      className="py-8 text-center text-white/50"
                    >
                      Nenhum lead nesta fila.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
          </>
        )}

      </main>
    </div>
  );
}
