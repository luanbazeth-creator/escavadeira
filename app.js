/* 3ª Geração Terraplenagem — protótipo mobile-first.
   Nesta versão, os dados ficam no navegador. Login/permissões compartilhadas
   exigem Firebase Authentication + Cloud Firestore e regras de segurança. */
// ============================================================================
// 1. CONFIGURAÇÕES E DADOS INICIAIS
// ============================================================================
const KEY = "terceira_geracao_mobile_v2";
const machineDefaults = [
    { id: "case-01", name: "CASE", code: "ESC-01", model: "CASE", meter: 0, oilInterval: 250, lastOilAt: 0, status: "Disponível" },
    { id: "hyundai-02", name: "Hyundai", code: "ESC-02", model: "Hyundai", meter: 0, oilInterval: 250, lastOilAt: 0, status: "Disponível" },
    { id: "sany-03", name: "Sany", code: "ESC-03", model: "Sany", meter: 0, oilInterval: 250, lastOilAt: 0, status: "Disponível" }
];
// Cada máquina tem seu próprio catálogo e saldo. Quantidade por troca não é saldo.
const hyundaiDefaults = ["Filtro de motor", "Filtro de diesel", "Filtro da bomba de diesel", "Refil de filtro de diesel", "Filtro de suspiro", "Filtro de ar interno", "Filtro de ar externo"].map((name, i) => ({ id: `hyundai-filter-${i + 1}`, machineId: "hyundai-02", name, quantity: 0, minQuantity: 1, notes: "" }));
const sanyDefaults = [
    { id: "sany-filter-1", name: "Filtro de motor grande", perChange: 1 },
    { id: "sany-filter-2", name: "Filtro de diesel", perChange: 1 },
    { id: "sany-filter-3", name: "Refil do filtro de diesel (papel interno)", perChange: 2 },
    { id: "sany-filter-4", name: "Filtro de ar interno", perChange: 1 },
    { id: "sany-filter-5", name: "Filtro de ar externo", perChange: 1 },
    { id: "sany-filter-6", name: "Filtro interno da cabine (ar-condicionado)", perChange: 1 },
    { id: "sany-filter-7", name: "Filtro externo da cabine (ar-condicionado)", perChange: 1 }
].map(item => ({ machineId: "sany-03", quantity: 0, minQuantity: Math.max(1, item.perChange), notes: "", ...item }));
const inventoryDefaults = [...hyundaiDefaults, ...sanyDefaults];
const defaults = { clients: [], machines: machineDefaults, hours: [], maintenance: [], jobs: [], profitEntries: [], inventory: inventoryDefaults, profile: { name: "Seja bem-vindo!", operatorName: "", operatorMachineId: "" }, acknowledgedOil: [] };
// ============================================================================
// 2. ARMAZENAMENTO LOCAL E MIGRAÇÃO DOS DADOS
// ============================================================================
// Faz uma cópia simples dos dados para evitar alterar os valores padrão.
function clone(x) { return JSON.parse(JSON.stringify(x));
}
// Restaura o catálogo Hyundai e separa a Sany sem duplicar saldos comuns.
function migrateInventory(savedInventory) {
    if (!Array.isArray(savedInventory)) return clone(inventoryDefaults);
    const oldHyundaiNames = { "hyundai-filter-1": "Filtro de motor grande", "hyundai-filter-4": "Refil do filtro de diesel (papel interno)" };
    const moved = { "sany-filter-6": "hyundai-filter-8", "sany-filter-7": "hyundai-filter-9" };
    const merged = inventoryDefaults.map(item => {
        const old = savedInventory.find(x => x.id === item.id && x.machineId === item.machineId);
        if (item.machineId === "hyundai-02") {
            if (!old) return { ...item };
            const restored = { ...item, ...old, name: old.name === oldHyundaiNames[item.id] ? item.name : (old.name || item.name) };
            if (item.id === "hyundai-filter-4" && old.perChange === 2 && old.minQuantity === 2) restored.minQuantity = 1;
            delete restored.perChange;
            return restored;
        }
        if (old) return { ...item, ...old };
        const misplaced = moved[item.id] && savedInventory.find(x => x.id === moved[item.id] && x.machineId === "hyundai-02");
        return misplaced ? { ...item, quantity: misplaced.quantity ?? 0, minQuantity: misplaced.minQuantity ?? item.minQuantity, notes: misplaced.notes ?? "" } : { ...item };
    });
    return [...merged, ...savedInventory.filter(x => !inventoryDefaults.some(item => item.id === x.id && item.machineId === x.machineId) && !(x.machineId === "hyundai-02" && Object.values(moved).includes(x.id)))];
}
// Recupera os dados salvos e ajusta registros de versões anteriores.
function load() {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY));
        if (!saved)
            return clone(defaults);
        const data = { ...clone(defaults), ...saved, inventory: migrateInventory(saved.inventory), machines: (saved.machines?.length ? saved.machines : clone(machineDefaults)).filter(m => !String(m.name || "").toLowerCase().includes("caterpillar")).map(m => ({ ...m, oilInterval: Number(m.oilInterval) === 15000 ? 250 : Number(m.oilInterval ?? 250) })), profile: { ...defaults.profile, ...saved.profile } };
        data.jobs = (data.jobs || []).map(j => {
            if (j.status === "Aguardando")
                j.status = "Agendado"; if ((!Array.isArray(j.payments) || !j.payments.length) && j.totalValue !== undefined) {
                    const count = j.paymentMethod === "Parcelado" ? Math.min(12, Math.max(2, parseInt(j.installments || 2, 10))) : 1;
                    const total = num(j.totalValue), base = Math.round(total / count * 100) / 100;
                    j.installments = count;
                    j.payments = Array.from({ length: count }, (_, i) => {
                        const d = new Date(`${j.endDate || j.date || new Date().toISOString().slice(0, 10)}T12:00:00`); if (j.paymentMethod === "Parcelado")
                            d.setMonth(d.getMonth() + i + 1); return { number: i + 1, amount: i === count - 1 ? Math.round((total - base * (count - 1)) * 100) / 100 : base, dueDate: d.toISOString().slice(0, 10), paid: false, paidDate: "" };
                    });
                } return j;
        });
        data.profitEntries = Array.isArray(data.profitEntries) ? data.profitEntries : [];
        return data;
    }
    catch {
        return clone(defaults);
    }
}
// ============================================================================
// 3. ESTADO DA APLICAÇÃO E FUNÇÕES UTILITÁRIAS
// ============================================================================
let db = load(), activeFilter = "", selectedClientId = null, toastTimer = null, pendingOilId = null, inventoryMachineId = "hyundai-02";
const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
const num = v => Number(v || 0);
const dateNow = () => new Date().toISOString().slice(0, 10);
const dateBR = v => {
    if (!v)
        return "—"; const [y, m, d] = v.split("-"); return `${d}/${m}/${y}`;
};
const fmtHours = v => `${num(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} h`;
const machine = id => db.machines.find(m => m.id === id);
const client = id => db.clients.find(c => c.id === id);
const machineLabel = id => machine(id)?.name || "Máquina não definida";
const clientLabel = j => client(j.clientId)?.name || j.clientName || "Cliente";
// Salva o estado atual no navegador e atualiza as telas.
function save() {
    localStorage.setItem(KEY, JSON.stringify(db)); renderAll(); if (selectedClientId && $("view-cliente-perfil") && !$("view-cliente-perfil").classList.contains("hidden"))
        showClientProfile(selectedClientId);
}
// Exibe uma mensagem temporária na parte inferior da tela.
function notify(msg) { const el = $("toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2400); }
// Troca a tela visível e atualiza o item selecionado na navegação.
function go(view) {
    document.querySelectorAll(".view").forEach(v => v.classList.add("hidden")); $("view-" + view).classList.remove("hidden"); document.querySelectorAll("[data-go]").forEach(b => {
        if (b.classList.contains("bottom-link"))
            b.classList.toggle("active", b.dataset.go === view);
    }); window.scrollTo({ top: 0, behavior: "smooth" }); renderAll();
}
document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => go(b.dataset.go)));
function totalHours() { return db.hours.reduce((sum, h) => sum + num(h.hours), 0); }
function activeOilAlerts() { return db.machines.filter(m => num(m.oilInterval) > 0 && num(m.meter) - num(m.lastOilAt) >= num(m.oilInterval)); }
function money(v) { return num(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); }
function statusClass(s) { return "status-" + String(s || "").replaceAll(" ", "-"); }
function initials(name) { return String(name || "?").trim().split(/\s+/).slice(0, 2).map(p => p[0] || "").join("").toUpperCase(); }
// ============================================================================
// 4. INVENTÁRIO DE PEÇAS — ESTOQUE POR MÁQUINA
// ============================================================================
// Considera também se faltam unidades para uma troca completa do item.
function inventoryIsLow(item) {
    return num(item.quantity) <= num(item.minQuantity) || num(item.quantity) < num(item.perChange);
}
// Monta os cartões da máquina escolhida.
function renderInventory() {
    if (!machine(inventoryMachineId)) inventoryMachineId = db.machines[0]?.id || "";
    $("inventoryMachine").innerHTML = db.machines.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("");
    $("inventoryMachine").value = inventoryMachineId;
    $("inventoryTitle").textContent = machineLabel(inventoryMachineId);
    $("inventoryHint").textContent = inventoryMachineId === "sany-03" ? "Diesel: 1 filtro + 2 refis internos de papel por troca." : "Controle o saldo de peças e filtros da máquina selecionada.";
    $("addInventoryItem").disabled = !inventoryMachineId;
    const items = (db.inventory || []).filter(x => x.machineId === inventoryMachineId);
    const low = items.filter(x => inventoryIsLow(x)).length;
    $("inventorySummary").innerHTML = `<div class="inventory-stat"><small>ITENS CADASTRADOS</small><strong>${items.length}</strong></div><div class="inventory-stat"><small>ESTOQUE BAIXO / ZERADO</small><strong>${low}</strong></div>`;
    $("inventoryList").innerHTML = items.length ? items.map(x => `<article class="inventory-card"><div class="inventory-card-head"><div class="inventory-icon">⚙️</div><div class="inventory-title"><h3>${esc(x.name)}</h3><small>${esc(machineLabel(x.machineId))} · Peças e filtros</small></div><span class="inventory-stock ${num(x.quantity) <= 0 ? 'stock-empty' : inventoryIsLow(x) ? 'stock-low' : 'stock-ok'}">${num(x.quantity) <= 0 ? 'Zerado' : inventoryIsLow(x) ? 'Estoque baixo' : 'Disponível'}</span></div><div class="inventory-count"><span>Quantidade disponível</span><strong>${num(x.quantity)} <small>un.</small></strong></div>${num(x.perChange) > 0 ? `<div class="inventory-per-change"><span>Quantidade por troca</span><b>${num(x.perChange)} un.</b></div>` : ""}<div class="inventory-actions"><button class="small-action primary" data-stock-add="${x.id}">＋ Entrada</button><button class="small-action" data-stock-remove="${x.id}">− Saída</button><button class="small-action" data-stock-edit="${x.id}">Editar</button></div></article>`).join("") : `<div class="empty-state">Nenhum item cadastrado.</div>`;
    document.querySelectorAll("[data-stock-add]").forEach(b => b.onclick = () => adjustStock(b.dataset.stockAdd, 1));
    document.querySelectorAll("[data-stock-remove]").forEach(b => b.onclick = () => adjustStock(b.dataset.stockRemove, -1));
    document.querySelectorAll("[data-stock-edit]").forEach(b => b.onclick = () => inventoryForm(b.dataset.stockEdit));
}
function adjustStock(id, direction) {
    const item = db.inventory.find(x => x.id === id); if (!item)
        return; const raw = prompt(`${direction > 0 ? 'Quantidade que entrou' : 'Quantidade que saiu'} de ${item.name}:`, direction < 0 && num(item.perChange) > 0 ? String(item.perChange) : '1'); if (raw === null)
        return; const qty = Number(raw.replace(',', '.')); if (!Number.isSafeInteger(qty) || qty <= 0) {
            notify('Informe uma quantidade inteira maior que zero.');
            return;
        } if (direction < 0 && qty > num(item.quantity)) {
            notify('A saída não pode ser maior que o estoque disponível.');
            return;
        } item.quantity = Math.max(0, num(item.quantity) + direction * qty); save(); notify(direction > 0 ? 'Entrada registrada.' : 'Saída registrada.');
}
function inventoryForm(id = null) {
    const item = db.inventory.find(x => x.id === id) || {}; const targetMachine = item.machineId || inventoryMachineId; if (!machine(targetMachine)) return; openForm(id ? 'Editar item' : 'Adicionar item ao inventário', field('name', 'Nome do item', 'text', { required: true }) + field('quantity', 'Quantidade disponível', 'number', { required: true, min: 0, step: '1' }) + field('minQuantity', 'Avisar quando chegar a', 'number', { required: true, min: 0, step: '1' }) + (targetMachine === 'hyundai-02' ? '' : field('perChange', 'Unidades por troca (0 = não definida)', 'number', { required: true, min: 0, step: '1' })) + field('notes', 'Observações', 'textarea', { full: true }), { ...item, quantity: item.quantity ?? 0, minQuantity: item.minQuantity ?? 1, perChange: item.perChange ?? 0 }, obj => {
        const record = { ...item, ...obj, id: item.id || uid(), machineId: targetMachine, quantity: num(obj.quantity), minQuantity: num(obj.minQuantity), perChange: num(obj.perChange) }; if (targetMachine === 'hyundai-02') delete record.perChange; if (item.id)
            db.inventory = db.inventory.map(x => x.id === item.id ? record : x);
        else
            db.inventory.push(record); return true;
    });
}
// Área do operador: escolha local, usada como padrão nos novos lançamentos.
function operatorMachine() { return machine(db.profile.operatorMachineId); }
function renderOperators() {
    const selected = operatorMachine();
    $("operatorName").value = db.profile.operatorName || "";
    $("operatorMachineList").innerHTML = db.machines.map(m => `<button type="button" class="operator-machine ${selected?.id === m.id ? "is-selected" : ""}" data-operator-machine="${esc(m.id)}" aria-pressed="${selected?.id === m.id}"><span class="operator-machine-icon">🚜</span><span><b>${esc(m.name)}</b><small>${esc(m.code || "")} · ${fmtHours(m.meter)}</small></span><strong>${selected?.id === m.id ? "✓" : "›"}</strong></button>`).join("") || `<div class="empty-state">Nenhuma máquina cadastrada.</div>`;
    $("operatorCurrent").textContent = selected ? selected.name : "Nenhuma máquina selecionada";
    $("operatorHours").disabled = $("operatorInventory").disabled = !selected;
    document.querySelectorAll("[data-operator-machine]").forEach(b => b.onclick = () => {
        db.profile.operatorName = $("operatorName").value.trim();
        db.profile.operatorMachineId = b.dataset.operatorMachine;
        save(); notify("Máquina selecionada.");
    });
}
function saveOperatorName() {
    db.profile.operatorName = $("operatorName").value.trim();
    localStorage.setItem(KEY, JSON.stringify(db));
}
// ============================================================================
// 5. ATUALIZAÇÃO DAS TELAS
// ============================================================================
// Ponto central de atualização: redesenha todas as áreas da aplicação.
function renderAll() { renderHome(); renderClients(); renderMachines(); renderInventory(); renderOperators(); renderHours(); renderMaintenance(); renderProfile(); renderProfits(); checkOilAlerts(); }
// ============================================================================
// 6. TELA INICIAL E RESUMOS
// ============================================================================
// Atualiza os indicadores e os resumos da página inicial.
function renderHome() {
    $("greetingName").textContent = db.profile.name || "Seja bem-vindo!";
    $("homeClients").textContent = db.clients.length;
    $("homeHours").textContent = fmtHours(totalHours());
    $("homeMachines").textContent = db.machines.length;
    const alerts = activeOilAlerts();
    $("homeOilAlert").classList.toggle("hidden", !alerts.length);
    if (alerts.length)
        $("homeOilText").textContent = alerts.map(m => m.name).join(", ") + " atingiu o intervalo de troca de óleo.";
    const jobs = [...db.jobs].sort((a, b) => (b.endDate || b.date || "").localeCompare(a.endDate || a.date || "")).slice(0, 4);
    $("recentJobs").innerHTML = jobs.length ? jobs.map(j => `<div class="recent-item"><span class="row-symbol">✓</span><div class="row-main"><b>${esc(clientLabel(j))}</b><small>${esc(machineLabel(j.machineId))} · ${esc(j.operator || "Operador não informado")}<br>${dateBR(j.startDate || j.date)}–${dateBR(j.endDate || j.date)} · ${fmtHours(j.hours)}<br><b>Valor: ${money(j.totalValue || 0)}</b> · ${esc(paymentStatusText(j))}</small></div><span class="status-badge ${statusClass(j.status || "Agendado")}">${esc(j.status || "Agendado")}</span></div>`).join("") : `<div class="empty-state">Nenhum atendimento registrado ainda.<br>Entre em Clientes e cadastre o primeiro serviço.</div>`;
}
// ============================================================================
// 7. CLIENTES, SERVIÇOS E PERFIS
// ============================================================================
// Desenha a lista de clientes e aplica busca/filtros.
function renderClients() {
    const q = ($("clientSearch")?.value || "").toLowerCase();
    const list = db.clients.filter(c => `${c.name} ${c.phone || ""} ${c.notes || ""} ${db.jobs.filter(j => j.clientId === c.id).map(j => machineLabel(j.machineId) + " " + (j.operator || "")).join(" ")}`.toLowerCase().includes(q)).filter(c => !activeFilter || latestJob(c.id)?.status === activeFilter);
    $("clientsCards").innerHTML = list.length ? list.map(c => {
        const j = latestJob(c.id), s = j?.status || "Sem serviço", pay = j?.paymentMethod || "À vista";
        const pays = Array.isArray(j?.payments) ? j.payments : [];
        const paymentDetails = pays.length ? `<div class="installment-list">${pays.map(p => `<div class="installment-row"><div><b>${p.number}/${pays.length} · ${money(p.amount)}</b><small>Vencimento: ${dateBR(p.dueDate)}</small></div><span class="payment-pill ${p.paid ? "is-paid" : "is-pending"}">${installmentPaid(p) ? "PAGO" : installmentDue(p) ? "PENDENTE" : "A VENCER"}</span></div>`).join("")}<div class="payment-totals"><span>Pago: <b>${money(pays.reduce((a, p) => a + installmentPaidAmount(p), 0))}</b></span><span>Em aberto: <b>${money(pays.reduce((a, p) => a + installmentRemaining(p), 0))}</b></span></div><button class="small-action primary payment-manage-button" data-payments-job="${j.id}">Ver / atualizar parcelas</button></div>` : `<div class="installment-list"><span class="payment-pill is-pending">${j.id ? "PAGAMENTO NÃO REGISTRADO" : "Nenhum serviço registrado"}</span></div>`;
        return `<article class="client-card"><div class="client-top"><div class="client-avatar">${esc(initials(c.name))}</div><div class="client-name-block"><div class="client-title-row"><h3>${esc(c.name)}</h3><button class="delete-client-button" data-delete-client="${c.id}" aria-label="Apagar ${esc(c.name)}" title="Apagar cliente">Apagar</button></div><button class="edit-under-name" data-edit-client="${c.id}">✎ Editar cliente</button></div><span class="status-badge ${j ? statusClass(s) : "status-pending"}">${esc(s)}</span></div>${j ? `<div class="client-meta"><div><span class="meta-label">MÁQUINA</span><span class="meta-value">${esc(j.machineId ? machineLabel(j.machineId) : "Não definida")}</span></div><div><span class="meta-label">OPERADOR</span><span class="meta-value">${esc(j.operator || "Não informado")}</span></div><div><span class="meta-label">HORAS DO SERVIÇO</span><span class="meta-value">${fmtHours(j.hours)}</span></div><div><span class="meta-label">PERÍODO DO SERVIÇO</span><span class="meta-value">${dateBR(j.startDate || j.date)} até ${dateBR(j.endDate || j.date)}</span></div><div><span class="meta-label">VALOR DO SERVIÇO</span><span class="meta-value">${money(j.totalValue || 0)}</span></div></div><div class="status-line"><label for="status-${c.id}">Status do serviço</label><select id="status-${c.id}" data-status-client="${c.id}">${["Agendado", "Atendido", "Recusado"].map(v => `<option ${s === v ? "selected" : ""}>${v}</option>`).join("")}</select></div><div class="status-line" style="margin-top:8px"><label>Forma de pagamento</label><span>${esc(pay)}</span></div>${paymentDetails}` : `<div class="empty-state compact">Cliente cadastrado. Nenhum serviço ou agendamento foi criado.</div>`}<div class="card-actions"><button class="small-action primary" data-profile-client="${c.id}">Ver perfil completo</button><button class="small-action" data-add-job="${c.id}">＋ Serviço</button></div></article>`;
    }).join("") : `<div class="empty-state">Nenhum cliente encontrado.<br>Toque em “＋ Novo” para cadastrar o primeiro cliente.</div>`;
    document.querySelectorAll("[data-edit-client]").forEach(b => b.onclick = () => clientForm(b.dataset.editClient));
    document.querySelectorAll("[data-delete-client]").forEach(b => b.onclick = () => deleteClient(b.dataset.deleteClient));
    document.querySelectorAll("[data-status-client]").forEach(el => el.onchange = () => {
        const c = client(el.dataset.statusClient); let j = latestJob(c.id); if (!j) {
            j = { id: uid(), clientId: c.id, clientName: c.name, date: dateNow(), status: el.value, hours: 0 };
            db.jobs.push(j);
        }
        else
            j.status = el.value; save(); notify("Status do serviço atualizado.");
    });
    document.querySelectorAll("[data-profile-client]").forEach(b => b.onclick = () => showClientProfile(b.dataset.profileClient));
    document.querySelectorAll("[data-add-job]").forEach(b => b.onclick = () => jobForm(null, b.dataset.addJob));
    document.querySelectorAll("[data-payments-job]").forEach(b => b.onclick = () => managePayments(b.dataset.paymentsJob));
}
function latestJob(clientId) { return db.jobs.filter(j => j.clientId === clientId).sort((a, b) => (b.endDate || b.date || "").localeCompare(a.endDate || a.date || ""))[0]; }
// ============================================================================
// 8. CADASTRO E CONTROLE DAS MÁQUINAS
// ============================================================================
// Desenha os cartões das máquinas e seus horímetros.
function renderMachines() {
    $("machinesList").innerHTML = db.machines.map(m => `<article class="machine-card"><div class="machine-head"><div class="machine-icon">🚜</div><div><h3>${esc(m.name)}</h3><p>${esc(m.code || "Sem código")} · ${esc(m.model || "Modelo não informado")}</p></div><span class="machine-badge">${esc(m.status || "Disponível")}</span></div><div class="machine-stats"><div class="machine-stat"><small>HORÍMETRO ATUAL</small><strong>${fmtHours(m.meter)}</strong></div><div class="machine-stat"><small>PRÓXIMA TROCA DE ÓLEO</small><strong>${fmtHours(num(m.lastOilAt) + num(m.oilInterval))}</strong></div></div><div class="machine-actions"><button class="small-action primary" data-edit-machine="${m.id}">Editar máquina</button><button class="small-action" data-machine-hours="${m.id}">＋ Lançar horas</button><button class="small-action" data-machine-profit="${esc(m.id)}">$ Lucros</button></div></article>`).join("") || `<div class="empty-state">Nenhuma máquina cadastrada.</div>`;
    document.querySelectorAll("[data-edit-machine]").forEach(b => b.onclick = () => machineForm(b.dataset.editMachine));
    document.querySelectorAll("[data-machine-hours]").forEach(b => b.onclick = () => hoursForm(b.dataset.machineHours));
    document.querySelectorAll("[data-machine-profit]").forEach(b => b.onclick = () => { profitMachineId = b.dataset.machineProfit; go("lucros"); });
}
// ============================================================================
// 9. HORAS TRABALHADAS E HORÍMETRO
// ============================================================================
// Atualiza os lançamentos e o resumo de horas trabalhadas.
function renderHours() {
    $("hoursGrandTotal").textContent = fmtHours(totalHours());
    $("hoursRecordCount").textContent = `${db.hours.length} registro(s)`;
    const rows = [...db.hours].sort((a, b) => (b.endDate || b.date || "").localeCompare(a.endDate || a.date || ""));
    $("hoursList").innerHTML = rows.length ? rows.map(h => `<article class="data-row"><span class="row-symbol">◷</span><div class="row-main"><b>${esc(client(h.clientId)?.name || "Cliente não vinculado")} · ${fmtHours(h.hours)}</b><small>${esc(machineLabel(h.machineId))} · ${dateBR(h.date)} · Operador: ${esc(h.operator || "—")}<br>Horímetro ${num(h.start).toLocaleString("pt-BR")} → ${num(h.end).toLocaleString("pt-BR")}${h.notes ? `<br>${esc(h.notes)}` : ""}</small></div><button class="small-action" data-delete-hours="${h.id}">Excluir</button></article>`).join("") : `<div class="empty-state">Ainda não há horas registradas.<br>Use “Registrar horas” para lançar o horímetro.</div>`;
    document.querySelectorAll("[data-delete-hours]").forEach(b => b.onclick = () => remove("hours", b.dataset.deleteHours, "registro de horas"));
}
// ============================================================================
// 10. MANUTENÇÃO E ALERTAS DE ÓLEO
// ============================================================================
// Mostra os registros de manutenção e alertas de óleo.
function renderMaintenance() {
    const alerts = activeOilAlerts();
    $("oilAlerts").innerHTML = alerts.map(m => `<article class="oil-warning"><h3>⚠ Troca de óleo pendente — ${esc(m.name)}</h3><p>Horímetro atual: ${fmtHours(m.meter)}. Intervalo configurado: ${fmtHours(m.oilInterval)} desde a última troca em ${fmtHours(m.lastOilAt)}.</p><button data-oil-ack="${m.id}">Ver alerta</button> <button data-oil-done="${m.id}">Registrar troca realizada</button></article>`).join("");
    document.querySelectorAll("[data-oil-ack]").forEach(b => b.onclick = () => showOilAlert(machine(b.dataset.oilAck)));
    document.querySelectorAll("[data-oil-done]").forEach(b => b.onclick = () => recordOilChange(b.dataset.oilDone));
    const rows = [...db.maintenance].sort((a, b) => (b.endDate || b.date || "").localeCompare(a.endDate || a.date || ""));
    $("maintenanceList").innerHTML = rows.length ? rows.map(m => `<article class="maintenance-card"><h3>${esc(m.type)} · ${esc(machineLabel(m.machineId))}</h3><p>${dateBR(m.date)} · ${m.quantity ? esc(m.quantity) + " " + esc(m.unit || "L") + " · " : ""}${m.meter ? fmtHours(m.meter) + " · " : ""}${esc(m.notes || "Sem observações")}</p></article>`).join("") : `<div class="empty-state">Nenhum registro de manutenção.<br>Registre as trocas para atualizar os alertas da frota.</div>`;
}
// ============================================================================
// 11. PERFIL, BACKUP E PREFERÊNCIAS
// ============================================================================
// Preenche os dados do perfil da empresa/usuário.
function renderProfile() { $("userName").value = db.profile.name || ""; }
// Verifica se alguma máquina atingiu o intervalo de troca de óleo.
function checkOilAlerts() {
    const alerts = activeOilAlerts();
    $("notificationDot").style.display = alerts.length ? "block" : "none";
    const unseen = alerts.find(m => !db.acknowledgedOil.includes(m.id));
    if (unseen && !$("oilDialog").open)
        showOilAlert(unseen);
}
function showOilAlert(m) {
    if (!m)
        return; pendingOilId = m.id; $("oilDialogTitle").textContent = `Hora de trocar o óleo — ${m.name}`; $("oilDialogText").textContent = `O horímetro de ${m.name} chegou a ${fmtHours(m.meter)}. O intervalo de troca configurado é ${fmtHours(m.oilInterval)}.`; if (!$("oilDialog").open)
        $("oilDialog").showModal();
}
$("ackOilBtn").onclick = () => {
    if (pendingOilId && !db.acknowledgedOil.includes(pendingOilId))
        db.acknowledgedOil.push(pendingOilId); $("oilDialog").close(); save(); notify("Aviso confirmado. Registre a troca quando o serviço for realizado.");
};
function recordOilChange(machineId) {
    const m = machine(machineId); if (!m)
        return; const rec = { id: uid(), machineId, type: "Troca de óleo", date: dateNow(), meter: num(m.meter), quantity: "", unit: "L", notes: "Troca registrada" }; db.maintenance.push(rec); m.lastOilAt = num(m.meter); db.acknowledgedOil = db.acknowledgedOil.filter(x => x !== machineId); save(); notify("Troca registrada; próximo alerta atualizado.");
}
// Gera um campo de formulário reutilizável (texto, número, seleção etc.).
function field(name, label, type = "text", options = {}) {
    let input = ""; if (type === "select")
        input = `<select name="${name}" ${options.required ? "required" : ""}>${(options.items || []).map(x => `<option value="${esc(x.value)}">${esc(x.label)}</option>`).join("")}</select>`;
    else if (type === "textarea")
        input = `<textarea name="${name}" placeholder="${esc(options.placeholder || "")}"></textarea>`;
    else
        input = `<input name="${name}" type="${type}" ${options.required ? "required" : ""} ${options.min !== undefined ? `min="${options.min}"` : ""} ${options.step ? `step="${options.step}"` : ""} placeholder="${esc(options.placeholder || "")}">`; return `<div class="field${options.full ? " full" : ""}"><label>${label}${options.required ? " *" : ""}</label>${input}</div>`;
}
// ============================================================================
// 12. FORMULÁRIOS E JANELAS DE DIÁLOGO
// ============================================================================
// Abre o modal padrão e conecta o formulário à função de gravação.
function openForm(title, markup, record, callback) {
    $("modalTitle").textContent = title; $("modalFields").innerHTML = markup; for (const [k, v] of Object.entries(record || {})) {
        const el = $("modalForm").elements.namedItem(k);
        if (el)
            el.value = v ?? "";
    } $("modalForm").querySelectorAll('input[type="number"]').forEach(el => {
        el.addEventListener("focus", () => {
            if (el.value !== "" && Number(el.value) === 0)
                el.value = "";
        });
    }); const dlg = $("formDialog"); $("modalForm").onsubmit = e => {
        e.preventDefault(); const obj = Object.fromEntries(new FormData($("modalForm")).entries()); if (!callback(obj))
            return; dlg.close(); save();
    }; dlg.showModal();
}
// Cria ou edita clientes. Novo cadastro também cria entrada em Agendado.
function clientForm(editId = null) {
    const c = client(editId) || {}; openForm(editId ? "Editar cliente" : "Novo cliente", field("name", "Nome do cliente", "text", { required: true, full: true }) + field("phone", "Telefone / WhatsApp", "tel") + field("notes", "Endereço ou observações", "textarea", { full: true }), c, obj => {
        if (!obj.name.trim()) {
            notify("Informe o nome do cliente.");
            return false;
        } if (c.id) {
            Object.assign(c, obj);
        } else {
            // Novo cliente também recebe um registro inicial na agenda.
            // Os detalhes do serviço podem ser completados posteriormente.
            const newClient = { ...obj, id: uid() };
            db.clients.push(newClient);
            const today = dateNow();
            db.jobs.push({
                id: uid(), clientId: newClient.id,
                date: today, startDate: today, endDate: today,
                machineId: "", operator: "", meterStart: 0, meterEnd: 0,
                hours: 0, hourlyRate: 0, totalValue: 0,
                paymentMethod: "À vista", installments: 1, payments: [],
                status: "Agendado",
                notes: "Agendamento inicial criado junto com o cadastro. Complete os dados do serviço."
            });
            notify("Cliente cadastrado e enviado para Agendado!");
        }
        return true;
    });
}
function deleteClient(id) {
    const c = client(id);
    if (!c)
        return;
    const jobCount = db.jobs.filter(j => j.clientId === id).length;
    const hoursCount = db.hours.filter(h => h.clientId === id).length;
    const details = [];
    if (jobCount)
        details.push(`${jobCount} serviço(s)`);
    if (hoursCount)
        details.push(`${hoursCount} lançamento(s) de horas`);
    const warning = details.length ? ` Também serão apagados ${details.join(" e ")} vinculados a ele.` : "";
    if (!confirm(`Tem certeza de que deseja apagar o cliente “${c.name}”?${warning} Essa ação não pode ser desfeita.`))
        return;
    db.clients = db.clients.filter(x => x.id !== id);
    db.jobs = db.jobs.filter(j => j.clientId !== id);
    db.hours = db.hours.filter(h => h.clientId !== id);
    if (selectedClientId === id) {
        selectedClientId = null;
        go("clientes");
    }
    save();
    notify(`Cliente “${c.name}” apagado.`);
}
// Cria ou edita um serviço/agendamento e calcula horas e valores.
function jobForm(jobId = null, clientId = null) {
    const j = db.jobs.find(x => x.id === jobId) || {};
    if (!db.clients.length) {
        notify("Cadastre um cliente antes de registrar um serviço.");
        go("clientes");
        return;
    }
    const machines = db.machines.map(m => ({ value: m.id, label: m.name }));
    const paymentItems = [{ value: "À vista", label: "À vista" }, { value: "Parcelado", label: "Parcelado" }];
    const installItems = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `${i + 1} vez(es)` }));
    const markup = field("clientId", "Cliente", "select", { required: true, items: db.clients.map(c => ({ value: c.id, label: c.name })) }) +
        field("machineId", "Máquina", "select", { required: true, items: machines }) +
        field("operator", "Nome do operador", "text", { required: true, full: true }) +
        field("startDate", "Data inicial do serviço", "date", { required: true }) +
        field("meterStart", "Horímetro inicial (h)", "number", { required: true, min: 0, step: "0.1" }) +
        field("endDate", "Data final do serviço", "date", { required: true }) +
        field("meterEnd", "Horímetro final (h)", "number", { required: true, min: 0, step: "0.1" }) +
        `<div class="field full"><label>Horas trabalhadas (calculado automaticamente)</label><input name="hoursDisplay" value="0 h" readonly><small style="color:#aab3c1">Horímetro final menos horímetro inicial.</small></div>` +
        field("hourlyRate", "Valor por hora da máquina (R$)", "number", { required: true, min: 0, step: "0.01" }) +
        `<div class="field full"><label>Valor total do serviço</label><input name="totalValueDisplay" value="R$ 0,00" readonly style="font-size:18px;font-weight:700;color:#8fc6ff"><small style="color:#aab3c1">Horas trabalhadas × valor da hora.</small></div>` +
        field("paymentMethod", "Forma de pagamento", "select", { required: true, items: paymentItems }) +
        field("installments", "Quantidade de parcelas (até 12)", "select", { items: installItems }) +
        `<div class="field full" id="installmentPreviewWrap"><label>Resumo do pagamento</label><div id="installmentPreview" class="payment-preview" aria-live="polite">À vista — ${money(num(j.totalValue))}</div><small>Ao escolher “Parcelado”, o valor de cada parcela é calculado automaticamente.</small></div>` +
        field("status", "Status do serviço", "select", { required: true, items: ["Agendado", "Atendido", "Recusado"].map(v => ({ value: v, label: v })) }) +
        field("notes", "Observações do serviço", "textarea", { full: true });
    const startingMachine = machine(j.machineId || (!jobId && operatorMachine()?.id) || machines[0]?.value);
    const startingMeter = num(startingMachine?.meter);
    const defaultsJ = { ...j, machineId: j.machineId || startingMachine?.id || "", operator: j.operator || (!jobId ? db.profile.operatorName : "") || "", clientId: clientId || j.clientId || "", startDate: j.startDate || j.date || dateNow(), endDate: j.endDate || j.date || dateNow(), meterStart: j.meterStart ?? startingMeter, meterEnd: j.meterEnd ?? startingMeter, hourlyRate: j.hourlyRate ?? 0, paymentMethod: j.paymentMethod || "À vista", installments: j.installments || 1, status: j.status || "Agendado" };
    openForm(jobId ? "Editar serviço" : "Registrar serviço", markup, defaultsJ, obj => {
        if (!obj.clientId || !obj.machineId) {
            notify("Selecione o cliente e a máquina.");
            return false;
        }
        const start = num(obj.meterStart), end = num(obj.meterEnd), rate = num(obj.hourlyRate);
        if (obj.endDate < obj.startDate) {
            notify("A data final não pode ser anterior à data inicial.");
            return false;
        }
        if (end < start) {
            notify("O horímetro final não pode ser menor que o inicial.");
            return false;
        }
        const hours = Math.round((end - start) * 100) / 100;
        const totalValue = Math.round(hours * rate * 100) / 100;
        const count = obj.paymentMethod === "Parcelado" ? Math.min(12, Math.max(1, parseInt(obj.installments || "2", 10))) : 1;
        const oldPayments = Array.isArray(j.payments) ? j.payments : [];
        const payments = Array.from({ length: count }, (_, i) => {
            const old = oldPayments[i]; const d = new Date(`${obj.endDate}T12:00:00`); if (obj.paymentMethod === "Parcelado") d.setMonth(d.getMonth() + i + 1); const amount = Math.round((totalValue / count) * 100) / 100; return { number: i + 1, amount: old ? Math.max(amount, num(old.amount)) : amount, paidAmount: old ? installmentPaidAmount(old) : 0, dueDate: old?.dueDate || d.toISOString().slice(0, 10), paid: old ? installmentPaid(old) : false, paidDate: old?.paidDate || "" };
        });
        if (count > 1 && payments.length)
            payments[payments.length - 1].amount = Math.round((totalValue - payments.slice(0, -1).reduce((sum, p) => sum + p.amount, 0)) * 100) / 100;
        const item = { ...j, ...obj, id: j.id || uid(), date: obj.startDate, startDate: obj.startDate, endDate: obj.endDate, meterStart: start, meterEnd: end, hours, hourlyRate: rate, totalValue, paymentMethod: obj.paymentMethod, installments: count, payments, clientName: client(obj.clientId)?.name || "" };
        delete item.hoursDisplay;
        delete item.totalValueDisplay;
        if (j.id)
            db.jobs = db.jobs.map(x => x.id === j.id ? item : x);
        else
            db.jobs.push(item);
        const m = machine(item.machineId);
        if (m)
            m.meter = Math.max(num(m.meter), end);
        return true;
    });
    const form = $("modalForm"), hoursEl = form.elements.namedItem("hoursDisplay"), totalEl = form.elements.namedItem("totalValueDisplay");
    const payment = form.elements.namedItem("paymentMethod"), install = form.elements.namedItem("installments"), preview = $("installmentPreview");
    const updateTotals = () => { const a = num(form.elements.namedItem("meterStart")?.value), b = num(form.elements.namedItem("meterEnd")?.value), r = num(form.elements.namedItem("hourlyRate")?.value), h = Math.max(0, b - a), total = Math.round(h * r * 100) / 100; hoursEl.value = `${h.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} h`; totalEl.value = money(total); updateInstallments(total); };
    const updateInstallments = (total = num(String(totalEl.value || "").replace(/[^0-9,.-]/g, "").replace(".", "").replace(",", "."))) => { const isParcelado = payment.value === "Parcelado"; install.closest(".field").style.display = isParcelado ? "grid" : "none"; $("installmentPreviewWrap").style.display = "grid"; const count = isParcelado ? Math.min(12, Math.max(1, parseInt(install.value || "2", 10))) : 1; const each = Math.round((total / count) * 100) / 100; preview.textContent = isParcelado ? `${count}x de ${money(each)}${Math.round((total - each * (count - 1)) * 100) / 100 !== each ? ` · última de ${money(Math.round((total - each * (count - 1)) * 100) / 100)}` : ""}` : `À vista — ${money(total)}`; };
    ["meterStart", "meterEnd", "hourlyRate"].forEach(n => form.elements.namedItem(n)?.addEventListener("input", updateTotals));
    payment.addEventListener("change", () => updateInstallments(num(String(totalEl.value || "").replace(/[^0-9,.-]/g, "").replace(".", "").replace(",", "."))));
    install.addEventListener("change", () => updateInstallments(num(String(totalEl.value || "").replace(/[^0-9,.-]/g, "").replace(".", "").replace(",", "."))));
    form.elements.namedItem("machineId")?.addEventListener("change", () => {
        if (jobId) return;
        const meter = num(machine(form.elements.namedItem("machineId").value)?.meter);
        form.elements.namedItem("meterStart").value = meter;
        form.elements.namedItem("meterEnd").value = meter;
        updateTotals();
    });
    updateTotals();
}
// Cadastra ou edita uma máquina da frota.
function machineForm(editId = null) {
    const m = machine(editId) || {}; openForm(editId ? "Editar máquina" : "Cadastrar máquina", field("name", "Nome da máquina", "text", { required: true }) + field("code", "Código interno", "text") + field("model", "Modelo", "text") + field("meter", "Horímetro atual (h)", "number", { min: 0, step: "0.1", required: true }) + field("oilInterval", "Intervalo de troca de óleo (h)", "number", { min: 0, step: "1", required: true }) + field("lastOilAt", "Horímetro da última troca (h)", "number", { min: 0, step: "0.1", required: true }) + field("status", "Situação", "select", { items: ["Disponível", "Em operação", "Em manutenção"].map(s => ({ value: s, label: s })) }), { ...m, meter: m.meter ?? 0, oilInterval: m.oilInterval ?? 250, lastOilAt: m.lastOilAt ?? 0, status: m.status || "Disponível" }, obj => {
        const item = { ...m, ...obj, id: m.id || uid(), meter: num(obj.meter), oilInterval: num(obj.oilInterval), lastOilAt: num(obj.lastOilAt) }; if (m.id)
            db.machines = db.machines.map(x => x.id === m.id ? item : x);
        else
            db.machines.push(item); return true;
    });
}
// Registra horas avulsas vinculadas a uma máquina e, opcionalmente, cliente.
function hoursForm(machineId = null, clientId = null) {
    if (!db.clients.length) {
        notify("Cadastre um cliente antes de lançar horas.");
        go("clientes");
        return;
    } const initialMachine = machine(machineId || operatorMachine()?.id || db.machines[0]?.id); const initialMeter = num(initialMachine?.meter); openForm("Registrar horas para cliente", field("clientId", "Cliente", "select", { required: true, items: db.clients.map(c => ({ value: c.id, label: c.name })) }) + field("machineId", "Máquina", "select", { required: true, items: db.machines.map(m => ({ value: m.id, label: m.name })) }) + field("date", "Data", "date", { required: true }) + field("operator", "Nome do operador", "text", { required: true }) + field("start", "Horímetro inicial (h)", "number", { min: 0, step: "0.1", required: true }) + field("end", "Horímetro final (h)", "number", { min: 0, step: "0.1", required: true }) + field("notes", "Observações", "textarea", { full: true }), { clientId: clientId || db.clients[0]?.id || "", machineId: machineId || operatorMachine()?.id || db.machines[0]?.id || "", date: dateNow(), operator: db.profile.operatorName || "", start: initialMeter, end: initialMeter }, obj => {
        const start = num(obj.start), end = num(obj.end); if (end < start) {
            notify("O horímetro final não pode ser menor que o inicial.");
            return false;
        } const m = machine(obj.machineId); if (m && start < num(m.meter) && end <= num(m.meter)) {
            notify("Confira o horímetro: esse lançamento parece anterior ao valor atual da máquina.");
            return false;
        } db.hours.push({ ...obj, id: uid(), start, end, hours: Math.round((end - start) * 100) / 100 }); if (m)
            m.meter = Math.max(num(m.meter), end); return true;
    }); const form = $("modalForm"), machineSelect = form.elements.namedItem("machineId"); machineSelect?.addEventListener("change", () => { const m = machine(machineSelect.value); const meter = num(m?.meter); form.elements.namedItem("start").value = meter; form.elements.namedItem("end").value = meter; });
}
// Registra uma manutenção realizada.
function maintenanceForm() {
    openForm("Registrar óleo / manutenção", field("machineId", "Máquina", "select", { required: true, items: db.machines.map(m => ({ value: m.id, label: m.name })) }) + field("type", "Tipo de registro", "select", { required: true, items: ["Troca de óleo", "Nível de óleo", "Consumo de óleo", "Manutenção preventiva", "Manutenção corretiva", "Outro"].map(s => ({ value: s, label: s })) }) + field("date", "Data", "date", { required: true }) + field("quantity", "Quantidade", "number", { min: 0, step: "0.1" }) + field("unit", "Unidade", "select", { items: [{ value: "L", label: "Litros" }, { value: "un", label: "Unidades" }, { value: "h", label: "Horas" }] }) + field("meter", "Horímetro do serviço (h)", "number", { min: 0, step: "0.1" }) + field("notes", "Observações", "textarea", { full: true }), { date: dateNow(), unit: "L" }, obj => {
        const m = machine(obj.machineId); if (obj.type === "Troca de óleo" && m) {
            m.lastOilAt = num(obj.meter) || num(m.meter);
            db.acknowledgedOil = db.acknowledgedOil.filter(x => x !== m.id);
        } db.maintenance.push({ ...obj, id: uid() }); return true;
    });
}
// Calcula quanto já foi recebido em uma parcela, respeitando o valor cobrado.
function installmentPaidAmount(p) { return Math.min(num(p.amount), Math.max(0, num(p.paidAmount ?? (p.paid ? p.amount : 0)))); }
// Calcula o saldo que ainda falta receber da parcela.
function installmentRemaining(p) { return Math.max(0, Math.round((num(p.amount) - installmentPaidAmount(p)) * 100) / 100); }
// Informa se a parcela foi totalmente quitada.
function installmentPaid(p) { return installmentRemaining(p) <= 0.009; }
// Identifica parcelas vencidas que ainda têm saldo.
function installmentDue(p) { return !!p.dueDate && p.dueDate <= dateNow() && !installmentPaid(p); }
// Padroniza os dados das parcelas para manter compatibilidade com registros antigos.
function normalizePayments(j) { j.payments = (j.payments || []).map((p, i) => ({ ...p, number: p.number || i + 1, paidAmount: installmentPaidAmount(p), paid: installmentPaid(p), paidDate: p.paidDate || "" })); }
// Resume a situação financeira de um serviço.
function paymentSummary(j) {
    const payments = Array.isArray(j.payments) ? j.payments : [];
    if (!payments.length) return "Pagamento ainda não detalhado.";
    const paid = payments.reduce((sum, p) => sum + installmentPaidAmount(p), 0);
    const remaining = payments.reduce((sum, p) => sum + installmentRemaining(p), 0);
    if (remaining <= 0.009) return "PAGO · serviço quitado";
    const overdue = payments.some(installmentDue);
    return overdue ? `PENDENTE · vencimento ultrapassado · ${money(remaining)} em aberto` : paid > 0 ? `PAGAMENTO PARCIAL · ${money(remaining)} em aberto` : `PENDENTE · ${money(remaining)} em aberto`;
}
function paymentStatusText(j) { return paymentSummary(j); }
// Tela/modal para registrar parcelas e recebimentos parciais.
function managePayments(jobId) {
    const j = db.jobs.find(x => x.id === jobId); if (!j) return;
    if (!Array.isArray(j.payments)) j.payments = [];
    normalizePayments(j);
    const paidTotal = () => j.payments.reduce((a, p) => a + installmentPaidAmount(p), 0);
    const dueTotal = () => j.payments.reduce((a, p) => a + installmentRemaining(p), 0);
    const render = () => {
        const payments = j.payments;
        $("paymentDialogTitle").textContent = `Pagamento · ${clientLabel(j)}`;
        $("paymentDialogSummary").innerHTML = `<div class="payment-total-card"><small>VALOR CADASTRADO</small><strong>${money(j.payments.reduce((a,p)=>a+num(p.amount),0))}</strong><span>Recebido: ${money(paidTotal())} · Saldo: ${money(dueTotal())}</span><div class="payment-progress"><i style="width:${Math.min(100, paidTotal() / Math.max(0.01, j.payments.reduce((a,p)=>a+num(p.amount),0)) * 100)}%"></i></div><small>${esc(paymentSummary(j))}</small></div><form id="addInstallmentForm" class="payment-add-form"><b>Adicionar parcela</b><div class="field"><label>Valor da parcela (R$)</label><input name="amount" type="number" min="0.01" step="0.01" required placeholder="Ex.: 4000"></div><div class="field"><label>Vencimento</label><input name="dueDate" type="date" required value="${dateNow()}"></div><button class="small-action primary" type="submit">＋ Adicionar parcela</button></form>`;
        $("paymentDialogItems").innerHTML = payments.length ? payments.map(p => `<article class="payment-item-card"><div class="payment-item-head"><span class="payment-number">${String(p.number).padStart(2,"0")}</span><div class="payment-item-info"><b>${money(installmentRemaining(p))} restante</b><small>Parcela ${p.number} · Valor: ${money(p.amount)} · Vencimento ${dateBR(p.dueDate)}</small><small>Recebido nesta parcela: ${money(installmentPaidAmount(p))}</small>${p.paidDate ? `<small class="paid-date">Último pagamento em ${dateBR(p.paidDate)}</small>` : ""}</div><span class="payment-pill ${installmentPaid(p) ? "is-paid" : "is-pending"}">${installmentPaid(p) ? "PAGO" : installmentDue(p) ? "PENDENTE" : "A VENCER"}</span></div>${!installmentPaid(p) ? `<form class="partial-payment-form" data-partial-form="${p.number}"><label>Registrar valor recebido (R$)<input type="number" name="received" min="0.01" max="${installmentRemaining(p)}" step="0.01" required placeholder="Até ${money(installmentRemaining(p))}"></label><label>Data do recebimento<input type="date" name="paidDate" value="${dateNow()}" required></label><button class="small-action primary" type="submit">Registrar pagamento</button></form>` : `<small class="paid-date">Parcela quitada</small>`}</article>`).join("") : `<div class="empty-state">Nenhuma parcela cadastrada. Use o formulário acima para adicionar.</div>`;
        $("addInstallmentForm").onsubmit = ev => { ev.preventDefault(); const f = new FormData(ev.currentTarget), amount = Math.round(Number(f.get("amount"))*100)/100, dueDate = String(f.get("dueDate")); if (!(amount > 0) || !dueDate) return; j.payments.push({ number: j.payments.length + 1, amount, paidAmount: 0, dueDate, paid: false, paidDate: "" }); j.paymentMethod = "Parcelado"; j.installments = j.payments.length; save(); managePayments(jobId); notify("Parcela adicionada."); };
        document.querySelectorAll("[data-partial-form]").forEach(form => form.onsubmit = ev => { ev.preventDefault(); const p = j.payments.find(x => x.number === Number(form.dataset.partialForm)); if (!p) return; const f = new FormData(form), received = Math.round(Number(f.get("received"))*100)/100, date = String(f.get("paidDate")); if (!(received > 0) || received > installmentRemaining(p) + 0.001) { notify("O valor precisa ser maior que zero e não pode ultrapassar o saldo da parcela."); return; } p.paidAmount = Math.round((installmentPaidAmount(p) + received)*100)/100; p.paid = installmentPaid(p); p.paidDate = date; save(); managePayments(jobId); notify(p.paid ? `Parcela ${p.number} quitada!` : `Pagamento parcial registrado. Restam ${money(installmentRemaining(p))}.`); });
    };
    render(); $("paymentDialog").showModal();
}
// Exclui um serviço após confirmação.
function deleteJob(jobId) {
    const j = db.jobs.find(x => x.id === jobId); if (!j)
        return; if (!confirm(`Tem certeza de que deseja apagar este serviço de ${clientLabel(j)}? O registro e suas parcelas serão excluídos. Essa ação não pode ser desfeita.`))
        return; const clientId = j.clientId; db.jobs = db.jobs.filter(x => x.id !== jobId); save(); notify("Serviço apagado."); showClientProfile(clientId);
}
// ============================================================================
// 13. PERFIL COMPLETO DO CLIENTE E PAGAMENTOS
// ============================================================================
// Abre a ficha detalhada do cliente, com horas, serviços e pagamentos.
function showClientProfile(id) {
    selectedClientId = id; const c = client(id); if (!c)
        return; const jobs = db.jobs.filter(j => j.clientId === id).sort((a, b) => (b.endDate || b.date || "").localeCompare(a.endDate || a.date || "")); const clientHourRecords = db.hours.filter(h => h.clientId === id).sort((a, b) => (b.endDate || b.date || "").localeCompare(a.endDate || a.date || "")); const hours = clientHourRecords.reduce((s, h) => s + num(h.hours), 0) + jobs.reduce((s, j) => s + num(j.hours), 0); $("clientProfileContent").innerHTML = `<div class="client-profile-hero"><span class="section-kicker">FICHA DO CLIENTE</span><h2>${esc(c.name)}</h2><p>${esc(c.phone || "Telefone não cadastrado")}</p><button class="edit-under-name" data-profile-edit="${c.id}">✎ Editar cliente</button></div><div class="profile-metrics"><div class="metric-box"><small>TOTAL DE HORAS DE SERVIÇO</small><strong>${fmtHours(hours)}</strong></div><div class="metric-box"><small>SERVIÇOS REGISTRADOS</small><strong>${jobs.length}</strong></div></div><div class="profile-section"><h3>Informações do cliente</h3><div class="machine-stat"><small>TELEFONE</small><strong>${esc(c.phone || "—")}</strong></div><div class="machine-stat" style="margin-top:8px"><small>OBSERVAÇÕES / LOCAL</small><strong>${esc(c.notes || "—")}</strong></div></div><div class="profile-section"><h3>Horas lançadas para este cliente</h3>${clientHourRecords.length ? clientHourRecords.map(h => `<div class="data-row" style="margin-bottom:8px"><span class="row-symbol">◷</span><div class="row-main"><b>${esc(machineLabel(h.machineId))} · ${fmtHours(h.hours)}</b><small>${dateBR(h.date)} · Operador: ${esc(h.operator || "—")}<br>Horímetro ${num(h.start).toLocaleString("pt-BR")} → ${num(h.end).toLocaleString("pt-BR")}${h.notes ? `<br>${esc(h.notes)}` : ""}</small></div></div>`).join("") : `<div class="empty-state">Nenhuma hora lançada diretamente para este cliente.</div>`}<button class="primary-button wide-button" data-profile-add-hours="${c.id}">＋ Lançar horas para este cliente</button></div><div class="profile-section"><h3>Serviços e máquinas</h3>${jobs.length ? jobs.map(j => `<div class="data-row" style="margin-bottom:8px"><span class="row-symbol">🚜</span><div class="row-main"><b>${esc(machineLabel(j.machineId))} · ${fmtHours(j.hours)}</b><small>${dateBR(j.startDate || j.date)} até ${dateBR(j.endDate || j.date)} · Operador: ${esc(j.operator || "—")}<br>Horímetro ${num(j.meterStart).toLocaleString("pt-BR")} → ${num(j.meterEnd).toLocaleString("pt-BR")} · ${fmtHours(j.hours)}<br>Hora: ${money(j.hourlyRate || 0)} · Total: ${money(j.totalValue || 0)}<br>Pagamento: ${esc(j.paymentMethod || "À vista")}${j.paymentMethod === "Parcelado" ? ` (${num(j.installments) || 2}x)` : ""}<br>${esc(j.notes || "Sem observações")}<br>${paymentSummary(j)}<br>${(j.payments || []).map(p => `Parcela ${p.number}: ${money(p.amount)} — recebido ${money(installmentPaidAmount(p))} — saldo ${money(installmentRemaining(p))} — ${installmentPaid(p) ? `PAGA em ${dateBR(p.paidDate)}` : installmentDue(p) ? "PENDENTE" : "A VENCER"}`).join("<br>")}<div class="service-action-row"><button class="small-action primary" data-payments-job="${j.id}">Ver parcelas</button><button class="small-action" data-edit-job="${j.id}">Editar</button><button class="small-action danger-action" data-delete-job="${j.id}">Apagar serviço</button></div></small></div><span class="status-badge ${statusClass(j.status || "Agendado")}">${esc(j.status || "Agendado")}</span></div>`).join("") : `<div class="empty-state">Nenhum serviço registrado para este cliente.</div>`}<button class="primary-button wide-button" data-profile-add-job="${c.id}" style="margin-top:12px">＋ Adicionar serviço</button></div>`; $("clientProfileContent").querySelector("[data-profile-edit]").onclick = () => clientForm(c.id); $("clientProfileContent").querySelector("[data-profile-add-job]").onclick = () => jobForm(null, c.id); $("clientProfileContent").querySelector("[data-profile-add-hours]").onclick = () => hoursForm(null, c.id); document.querySelectorAll("[data-payments-job]").forEach(b => b.onclick = () => managePayments(b.dataset.paymentsJob)); document.querySelectorAll("[data-edit-job]").forEach(b => b.onclick = () => jobForm(b.dataset.editJob)); document.querySelectorAll("[data-delete-job]").forEach(b => b.onclick = () => deleteJob(b.dataset.deleteJob)); go("cliente-perfil");
}
// Função genérica de exclusão com confirmação.
function remove(collection, id, label) {
    if (!confirm(`Excluir este ${label}?`))
        return; db[collection] = db[collection].filter(x => x.id !== id); save(); notify(`${label[0].toUpperCase() + label.slice(1)} excluído.`);
}

// ============================================================================
// 13B. FINANCEIRO — FATURAMENTO E RESULTADO ESTIMADO POR MÁQUINA
// Os lançamentos são independentes de pagamentos e estoque. Uma origem vinculada
// é uma cópia dos dados do serviço/hora no momento do lançamento, sem duplicação.
// ============================================================================
function profitLocalDate() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
let profitMachineId = db.profile.operatorMachineId || db.machines[0]?.id || "";
let profitMonth = profitLocalDate().slice(0,7);
const profitRound = v => Math.round((v + Number.EPSILON) * 100) / 100;
const profitKeys = ["hours", "hourlyRate", "dieselLiters", "dieselPrice", "oilLiters", "oilPrice", "otherCosts"];
function profitCalc(e) {
    const revenue = profitRound(num(e.hours) * num(e.hourlyRate));
    const diesel = profitRound(num(e.dieselLiters) * num(e.dieselPrice));
    const oil = profitRound(num(e.oilLiters) * num(e.oilPrice));
    const other = profitRound(num(e.otherCosts));
    const costs = profitRound(diesel + oil + other);
    return { revenue, diesel, oil, other, costs, result: profitRound(revenue-costs) };
}
function profitTotals(entries) {
    const total = { revenue:0, diesel:0, oil:0, other:0, costs:0, result:0, hours:0, dieselLiters:0, oilLiters:0 };
    entries.forEach(e => { const c = profitCalc(e); Object.keys(c).forEach(k => total[k] += c[k]); ["hours","dieselLiters","oilLiters"].forEach(k => total[k] += num(e[k])); });
    Object.keys(total).forEach(k => total[k] = profitRound(total[k]));
    return total;
}
function profitLiters(v) { return `${num(v).toLocaleString("pt-BR", {maximumFractionDigits:2})} L`; }
function profitTone(v) { return v < 0 ? "profit-negative" : v > 0 ? "profit-positive" : ""; }
function profitMachineEntries(id) { return db.profitEntries.filter(e => e.machineId === id); }
function renderProfits() {
    if (!machine(profitMachineId)) profitMachineId = db.machines[0]?.id || "";
    $("profitMachines").innerHTML = db.machines.map(m => `<button type="button" class="profit-tab ${m.id === profitMachineId ? "is-selected" : ""}" data-profit-machine="${esc(m.id)}" aria-pressed="${m.id === profitMachineId}">🚜 ${esc(m.name)}</button>`).join("");
    $("profitMachines").querySelectorAll("[data-profit-machine]").forEach(b => b.onclick = () => { profitMachineId = b.dataset.profitMachine; renderProfits(); });
    $("profitMonth").value = profitMonth;
    $("profitAllMonths").setAttribute("aria-pressed", String(!profitMonth));
    $("addProfitBtn").disabled = !profitMachineId;
    const entries = profitMachineEntries(profitMachineId).filter(e => !profitMonth || e.date?.startsWith(profitMonth)).sort((a,b) => b.date.localeCompare(a.date) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    const t = profitTotals(entries);
    $("profitSummary").innerHTML = `<div class="profit-hero"><span class="section-kicker">${esc(machineLabel(profitMachineId))} · RESULTADO ESTIMADO</span><strong class="${profitTone(t.result)}">${money(t.result)}</strong><small>${fmtHours(t.hours)} trabalhadas · ${t.hours > 0 ? money(t.result / t.hours)+" de resultado por hora" : "Sem horas lançadas"}</small></div><div class="profit-metrics"><div class="profit-metric"><small>FATURAMENTO BRUTO</small><b>${money(t.revenue)}</b></div><div class="profit-metric"><small>DESPESAS TOTAIS</small><b>${money(t.costs)}</b></div><div class="profit-metric"><small>DIESEL · ${profitLiters(t.dieselLiters)}</small><b>${money(t.diesel)}</b><small>${t.hours > 0 ? profitLiters(t.dieselLiters/t.hours)+"/h" : "—"}</small></div><div class="profit-metric"><small>ÓLEO · ${profitLiters(t.oilLiters)}</small><b>${money(t.oil)}</b></div><div class="profit-metric"><small>OUTROS GASTOS</small><b>${money(t.other)}</b></div><div class="profit-metric"><small>CUSTO POR HORA</small><b>${t.hours > 0 ? money(t.costs/t.hours) : "—"}</b></div></div>`;
    $("profitCount").textContent = `${entries.length} registro(s)`;
    $("profitList").innerHTML = entries.length ? entries.map(e => { const c = profitCalc(e); return `<article class="profit-entry"><div class="profit-entry-head"><div><b>${dateBR(e.date)}</b><small>${esc(e.operator || "Operador não informado")} ${e.sourceLabel ? "· " + esc(e.sourceLabel) : ""}</small></div><strong class="${profitTone(c.result)}">${money(c.result)}</strong></div><div class="profit-entry-details"><span>${fmtHours(e.hours)} × ${money(e.hourlyRate)}</span><b>${money(c.revenue)}</b><span>Diesel: ${profitLiters(e.dieselLiters)} × ${money(e.dieselPrice)}</span><b>${money(c.diesel)}</b><span>Óleo: ${profitLiters(e.oilLiters)} × ${money(e.oilPrice)}</span><b>${money(c.oil)}</b><span>Outros gastos</span><b>${money(c.other)}</b></div>${e.notes ? `<p class="profit-muted">${esc(e.notes)}</p>` : ""}<div class="profit-entry-actions"><button class="small-action" data-profit-edit="${esc(e.id)}">Editar</button><button class="small-action danger-action" data-profit-delete="${esc(e.id)}">Excluir</button></div></article>`; }).join("") : `<div class="empty-state">Nenhum lançamento financeiro neste período.<br>Registre as horas e os gastos para calcular o lucro estimado.</div>`;
    $("profitList").querySelectorAll("[data-profit-edit]").forEach(b => b.onclick = () => profitForm(b.dataset.profitEdit));
    $("profitList").querySelectorAll("[data-profit-delete]").forEach(b => b.onclick = () => remove("profitEntries", b.dataset.profitDelete, "lançamento financeiro"));
}
// Selecionar serviço/registro existente evita redigitar as horas. Não inclui
// automaticamente todas as horas, pois um serviço e um registro podem se sobrepor.
function profitSources(machineId, editId) {
    const used = new Set(db.profitEntries.filter(e => e.id !== editId).map(e => e.sourceId).filter(Boolean));
    const entries = [
        ...db.jobs.filter(j => j.machineId === machineId && j.status === "Atendido" && num(j.hours)>0).map(j => ({ value:"job:"+j.id, label:`Serviço: ${clientLabel(j)} · ${dateBR(j.endDate || j.date)} · ${fmtHours(j.hours)}`, date:j.endDate || j.date, hours:j.hours, hourlyRate:j.hourlyRate, operator:j.operator })),
        ...db.hours.filter(h => h.machineId === machineId && num(h.hours)>0).map(h => ({ value:"hours:"+h.id, label:`Horas: ${client(h.clientId)?.name || "Cliente"} · ${dateBR(h.date)} · ${fmtHours(h.hours)}`, date:h.date, hours:h.hours, operator:h.operator }))
    ];
    return entries.filter(e => !used.has(e.value));
}
function profitForm(editId = null) {
    const old = db.profitEntries.find(e => e.id === editId);
    const machineId = old?.machineId || profitMachineId;
    if (!machine(machineId)) return;
    const previous = [...profitMachineEntries(machineId)].sort((a,b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))[0];
    const sources = profitSources(machineId,editId);
    if (old?.sourceId && !sources.some(s => s.value === old.sourceId)) sources.push({value:old.sourceId,label:old.sourceLabel || "Registro original",date:old.date,hours:old.hours,hourlyRate:old.hourlyRate,operator:old.operator});
    const req = {required:true,min:0,step:"0.01"};
    const markup = `<div class="field full"><div class="profit-explain">Máquina: <b>${esc(machineLabel(machineId))}</b>. Escolha um registro existente ou informe as horas manualmente. Não lance as mesmas horas duas vezes.</div></div>` +
        field("sourceId","Usar horas já registradas (opcional)","select",{full:true,items:[{value:"",label:"Lançamento manual"},...sources]}) +
        field("date","Data do lançamento","date",{required:true}) + field("operator","Operador","text") +
        field("hours","Horas trabalhadas (h)","number",req) + field("hourlyRate","Valor cobrado por hora (R$)","number",req) +
        field("dieselLiters","Diesel gasto (litros)","number",req) + field("dieselPrice","Preço do diesel por litro (R$)","number",req) +
        field("oilLiters","Óleo gasto (litros)","number",req) + field("oilPrice","Preço do óleo por litro (R$)","number",req) +
        field("otherCosts","Outros gastos (R$)","number",{min:0,step:"0.01"}) + field("notes","Observações","textarea",{full:true}) +
        `<div class="field full"><label>Resultado do lançamento</label><div id="profitPreview" class="profit-preview" aria-live="polite"></div></div>`;
    const record = old || {date:profitLocalDate(),operator:db.profile.operatorName || "",sourceId:"",hours:"",hourlyRate:previous?.hourlyRate ?? "",dieselLiters:0,dieselPrice:previous?.dieselPrice ?? 0,oilLiters:0,oilPrice:previous?.oilPrice ?? 0,otherCosts:0};
    openForm(old ? "Editar lançamento" : `Novo lançamento · ${machineLabel(machineId)}`,markup,record,obj => {
        const values = Object.fromEntries(profitKeys.map(k => [k,Number(obj[k] || 0)]));
        if (!obj.date || profitKeys.some(k => !Number.isFinite(values[k]) || values[k]<0) || (values.dieselLiters>0 && values.dieselPrice<=0) || (values.oilLiters>0 && values.oilPrice<=0)) { notify("Confira os valores e informe o preço por litro dos produtos consumidos."); return false; }
        if (obj.sourceId && db.profitEntries.some(e => e.sourceId === obj.sourceId && e.id !== editId)) { notify("Este registro já foi lançado no financeiro."); return false; }
        const item = {id:old?.id || uid(),machineId,date:obj.date,operator:obj.operator.trim(),sourceId:obj.sourceId,sourceLabel:sources.find(s => s.value === obj.sourceId)?.label || "",notes:obj.notes.trim(),createdAt:old?.createdAt || new Date().toISOString(),...values};
        if (old) db.profitEntries = db.profitEntries.map(e => e.id === old.id ? item : e); else db.profitEntries.push(item);
        if (profitMonth && !item.date.startsWith(profitMonth)) profitMonth = item.date.slice(0,7);
        notify("Lançamento financeiro salvo."); return true;
    });
    const form = $("modalForm"), el = k => form.elements.namedItem(k);
    const update = () => { const c = profitCalc(Object.fromEntries(profitKeys.map(k => [k,el(k).value]))); $("profitPreview").innerHTML = `<div><span>Faturamento bruto</span><b>${money(c.revenue)}</b></div><div><span>Diesel</span><b>${money(c.diesel)}</b></div><div><span>Óleo</span><b>${money(c.oil)}</b></div><div><span>Outros gastos</span><b>${money(c.other)}</b></div><div><span>Despesas totais</span><b>${money(c.costs)}</b></div><div class="profit-preview-result"><span>Resultado estimado</span><strong class="${profitTone(c.result)}">${money(c.result)}</strong></div>`; };
    profitKeys.forEach(k => el(k).addEventListener("input",update));
    el("sourceId").addEventListener("change",() => { const source = sources.find(s => s.value === el("sourceId").value); if (!source) return; el("hours").value = source.hours; if (source.date) el("date").value = source.date; if (source.hourlyRate !== undefined) el("hourlyRate").value = source.hourlyRate; if (source.operator) el("operator").value = source.operator; update(); });
    update();
}
$("profitMonth").onchange = () => { profitMonth = $("profitMonth").value; renderProfits(); };
$("profitAllMonths").onclick = () => { profitMonth = ""; renderProfits(); };
$("addProfitBtn").onclick = () => profitForm();

// ============================================================================
// 14. EVENTOS E INICIALIZAÇÃO
// ============================================================================
$("inventoryMachine").onchange = () => { inventoryMachineId = $("inventoryMachine").value; renderInventory(); };
$("operatorName").addEventListener("change", saveOperatorName);
$("operatorHours").onclick = () => { if (!operatorMachine()) return; saveOperatorName(); go("horas"); hoursForm(operatorMachine().id); };
$("operatorInventory").onclick = () => { if (!operatorMachine()) return; saveOperatorName(); inventoryMachineId = operatorMachine().id; go("inventario"); };
$("addInventoryItem").onclick = () => inventoryForm();
$("addClientBtn").onclick = () => clientForm();
$("addMachineBtn").onclick = () => machineForm();
$("addHoursBtn").onclick = () => hoursForm();
$("addMaintenanceBtn").onclick = () => maintenanceForm();
$("clientSearch").addEventListener("input", renderClients);
$("clientStatusFilters").querySelectorAll("[data-filter]").forEach(b => b.onclick = () => { activeFilter = b.dataset.filter; $("clientStatusFilters").querySelectorAll(".filter-chip").forEach(x => x.classList.toggle("selected", x === b)); renderClients(); });
$("saveProfileBtn").onclick = () => { db.profile.name = $("userName").value.trim() || "Seja bem-vindo!"; save(); notify("Perfil atualizado."); };
$("backToClients").onclick = () => go("clientes");
$("notificationsBtn").onclick = () => {
    const m = activeOilAlerts()[0]; if (m)
        showOilAlert(m);
    else {
        go("manutencao");
        notify("Nenhum alerta de óleo pendente.");
    }
};
$("exportBtn").onclick = () => { const blob = new Blob([JSON.stringify(db, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "3a-geracao-backup.json"; a.click(); URL.revokeObjectURL(url); notify("Backup preparado para baixar."); };
$("closeModal").onclick = () => $("formDialog").close();
$("cancelModal").onclick = () => $("formDialog").close();
$("closePaymentDialog").onclick = () => $("paymentDialog").close();
$("closePaymentDialogBottom").onclick = () => $("paymentDialog").close();
renderAll();
