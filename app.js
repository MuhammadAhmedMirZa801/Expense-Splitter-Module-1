// ===== 1. CONNECTION (paste your own URL and publishable key here) =====
const SUPABASE_URL = "https://fdiomaphyxfkfnsovnhd.supabase.co";
const SUPABASE_KEY = "sb_publishable_VjEIpoBW-w20HOguDptC7A_RoFjG4ff";
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ===== 2. HELPERS =====
const $ = (id) => document.getElementById(id);
const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD
let currentGroup = null; // group whose members are open
let editingId = null;    // expense being edited

function showError(error) {
  $("message").textContent = error ? error.message : "";
}

function makeButton(text, style, onClick) {
  const button = document.createElement("button");
  button.className = `btn btn-sm ${style}`;
  button.textContent = text;
  button.addEventListener("click", onClick);
  return button;
}

function fillSelect(select, items, firstLabel) {
  const old = select.value;
  select.replaceChildren(new Option(firstLabel, ""));
  items.forEach((item) => select.add(new Option(item.name, item.id)));
  select.value = items.some((item) => item.id === old) ? old : "";
}

// ===== 3. LOGIN =====
function getCredentials() {
  return { email: $("email").value.trim(), password: $("password").value };
}

$("auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { error } = await db.auth.signInWithPassword(getCredentials());
  showError(error);
});

$("signup-btn").addEventListener("click", async () => {
  if (!$("auth-form").reportValidity()) return;
  const { error } = await db.auth.signUp(getCredentials());
  showError(error);
});

$("logout-btn").addEventListener("click", async () => {
  const { error } = await db.auth.signOut();
  showError(error);
});

// ===== 4. GROUPS =====
async function loadGroups() {
  const { data, error } = await db.from("groups").select("*").order("created_at");
  showError(error);
  if (error) return;

  $("group-list").replaceChildren();
  data.forEach((group) => {
    const li = document.createElement("li");
    li.className = "list-group-item d-flex align-items-center gap-2";
    const name = document.createElement("span");
    name.className = "me-auto";
    name.textContent = group.name;
    li.append(
      name,
      makeButton("Members", "btn-outline-primary", () => openGroup(group)),
      makeButton("Edit", "btn-outline-secondary", () => editGroup(group)),
      makeButton("Delete", "btn-outline-danger", () => deleteGroup(group))
    );
    $("group-list").append(li);
  });

  fillSelect($("expense-group"), data, "Personal expense");
  loadPayers();
  loadExpenses();
}

$("group-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("group-name").value.trim();
  if (!name) return;
  const { error } = await db.from("groups").insert({ name });
  showError(error);
  if (error) return;
  $("group-form").reset();
  loadGroups();
});

async function editGroup(group) {
  const name = prompt("New group name:", group.name)?.trim();
  if (!name) return;
  const { error } = await db.from("groups").update({ name }).eq("id", group.id);
  showError(error);
  if (!error) loadGroups();
}

async function deleteGroup(group) {
  if (!confirm(`Delete "${group.name}" and all its expenses?`)) return;
  const { error } = await db.from("groups").delete().eq("id", group.id);
  showError(error);
  if (error) return;
  if (currentGroup?.id === group.id) closeGroup();
  resetExpenseForm();
  loadGroups();
}

// ===== 5. MEMBERS =====
function openGroup(group) {
  currentGroup = group;
  $("members-title").textContent = `Members of ${group.name}`;
  $("member-list").replaceChildren();
  $("members-section").classList.remove("d-none");
  loadMembers();
}

function closeGroup() {
  currentGroup = null;
  $("members-section").classList.add("d-none");
}

async function loadMembers() {
  const groupId = currentGroup?.id;
  if (!groupId) return;
  const { data, error } = await db.from("members")
    .select("*").eq("group_id", groupId).order("name");
  if (groupId !== currentGroup?.id) return;
  showError(error);
  if (error) return;

  $("member-list").replaceChildren();
  data.forEach((member) => {
    const li = document.createElement("li");
    li.className = "list-group-item d-flex align-items-center gap-2";
    const name = document.createElement("span");
    name.className = "me-auto";
    name.textContent = member.name;
    li.append(
      name,
      makeButton("Edit", "btn-outline-secondary", () => editMember(member)),
      makeButton("Delete", "btn-outline-danger", () => deleteMember(member))
    );
    $("member-list").append(li);
  });

  loadPayers();
  loadExpenses();
}

$("member-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("member-name").value.trim();
  if (!name || !currentGroup) return;
  const { error } = await db.from("members").insert({ group_id: currentGroup.id, name });
  showError(error?.code === "23505"
    ? { message: "This member is already in the group." }
    : error);
  if (error) return;
  $("member-form").reset();
  loadMembers();
});

async function editMember(member) {
  const name = prompt("New name:", member.name)?.trim();
  if (!name) return;
  const { error } = await db.from("members").update({ name }).eq("id", member.id);
  showError(error);
  if (!error) loadMembers();
}

async function deleteMember(member) {
  if (!confirm(`Remove ${member.name}?`)) return;
  const { error } = await db.from("members").delete().eq("id", member.id);
  showError(error?.code === "23503"
    ? { message: "This member is part of an expense, so they can't be removed." }
    : error);
  if (!error) loadMembers();
}

// ===== 6. EXPENSES =====
function showParticipants(members) {
  const box = $("expense-participants");
  const unchecked = [...box.querySelectorAll("input:not(:checked)")].map((i) => i.value);
  box.replaceChildren();
  if (members.length) box.append("Shared by:");
  members.forEach((m) => {
    const label = document.createElement("label");
    label.className = "d-block";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.className = "form-check-input me-2";
    input.value = m.id;
    input.checked = !unchecked.includes(m.id);
    label.append(input, m.name);
    box.append(label);
  });
}

async function loadPayers() {
  const groupId = $("expense-group").value;
  const payer = $("expense-payer");
  payer.disabled = !groupId;
  payer.required = !!groupId;
  if (!groupId) {
    showParticipants([]);
    return fillSelect(payer, [], "Paid by: you");
  }
  const { data, error } = await db.from("members")
    .select("id, name").eq("group_id", groupId).order("name");
  if (groupId !== $("expense-group").value) return;
  if (error) return showError(error);
  fillSelect(payer, data, "Who paid?");
  showParticipants(data);
}

async function loadExpenses() {
  const { data, error } = await db.from("expenses")
    .select("*, groups(name), payer:members!expenses_group_id_paid_by_fkey(name), expense_participants(member_id, members(name))")
    .order("expense_date", { ascending: false });
  if (error) return showError(error);

  $("expense-list").replaceChildren();
  data.forEach((exp) => {
    const li = document.createElement("li");
    li.className = "list-group-item d-flex align-items-center gap-2";
    const text = document.createElement("div");
    text.className = "me-auto";
    const main = document.createElement("strong");
    main.textContent = `${exp.title}: Rs ${exp.amount}`;
    const details = document.createElement("div");
    details.className = "small text-muted";
    const names = exp.expense_participants.map((p) => p.members.name).join(", ");
    const who = exp.groups
      ? `${exp.groups.name}, paid by ${exp.payer.name}, shared by ${names || "not set"}`
      : "Personal";
    details.textContent = [exp.expense_date, exp.category, who, exp.receipt_note]
      .filter(Boolean).join(" · ");
    text.append(main, details);
    li.append(
      text,
      makeButton("Edit", "btn-outline-secondary", () => startEdit(exp)),
      makeButton("Delete", "btn-outline-danger", () => deleteExpense(exp))
    );
    $("expense-list").append(li);
  });
}

$("expense-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const groupId = $("expense-group").value;
  const title = $("expense-title").value.trim();
  if (!title) return;

  const { error } = await db.rpc("save_expense", {
    p_id: editingId,
    p_title: title,
    p_amount: Number($("expense-amount").value),
    p_category: $("expense-category").value,
    p_date: $("expense-date").value,
    p_note: $("expense-note").value.trim(),
    p_group_id: groupId || null,
    p_paid_by: groupId ? $("expense-payer").value : null,
    p_participants: [...document.querySelectorAll("#expense-participants input:checked")]
      .map((i) => i.value)
  });
  showError(error);
  if (error) return;
  resetExpenseForm();
  loadExpenses();
});

async function startEdit(exp) {
  editingId = exp.id;
  $("expense-title").value = exp.title;
  $("expense-amount").value = exp.amount;
  $("expense-category").value = exp.category;
  $("expense-date").value = exp.expense_date;
  $("expense-note").value = exp.receipt_note ?? "";
  $("expense-group").value = exp.group_id ?? "";
  $("expense-submit").textContent = "Update expense";
  $("expense-cancel").classList.remove("d-none");
  await loadPayers();
  $("expense-payer").value = exp.paid_by ?? "";
  const ids = exp.expense_participants.map((p) => p.member_id);
  document.querySelectorAll("#expense-participants input")
    .forEach((i) => (i.checked = !ids.length || ids.includes(i.value)));
  $("expense-form").scrollIntoView();
}

async function deleteExpense(exp) {
  if (!confirm(`Delete "${exp.title}"?`)) return;
  const { error } = await db.from("expenses").delete().eq("id", exp.id);
  showError(error);
  if (error) return;
  if (editingId === exp.id) resetExpenseForm();
  loadExpenses();
}

function resetExpenseForm() {
  editingId = null;
  $("expense-form").reset();
  $("expense-date").value = today();
  $("expense-submit").textContent = "Add expense";
  $("expense-cancel").classList.add("d-none");
  loadPayers();
}

$("expense-group").addEventListener("change", loadPayers);
$("expense-cancel").addEventListener("click", resetExpenseForm);

// ===== 7. START THE APP =====
resetExpenseForm();

db.auth.onAuthStateChange((event, session) => {
  $("auth-section").classList.toggle("d-none", !!session);
  $("app-section").classList.toggle("d-none", !session);
  $("user-email").textContent = session ? session.user.email : "";

  if (session) {
    setTimeout(loadGroups, 0);
  } else {
    closeGroup();
    $("group-list").replaceChildren();
    $("expense-list").replaceChildren();
    fillSelect($("expense-group"), [], "Personal expense");
    resetExpenseForm();
  }
});