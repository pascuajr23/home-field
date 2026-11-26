const groupsElement = document.querySelector("#app-groups");
const filterElement = document.querySelector("#filter");
const webUiFilterElement = document.querySelector("#webui-filter");
const stateElement = document.querySelector("#sync-state");
const countElement = document.querySelector("#app-count");
const runningElement = document.querySelector("#running-count");
const refreshInterval = 10_000;
let containers = [];

function appHref(container) {
  if (container.href) return container.href;
  if (!container.port || container.state !== "running") return null;

  const target = new URL(window.location.origin);
  target.protocol = "http:";
  target.port = String(container.port);
  target.pathname = "/";
  target.search = "";
  target.hash = "";
  return target.href;
}

function renderCard(container) {
  const href = appHref(container);
  const isRunning = container.state === "running";
  const card = document.createElement(href ? "a" : "article");
  card.className = `app-card ${href ? "is-clickable" : "is-unlinked"}`;
  if (href) {
    card.href = href;
    card.target = "_blank";
    card.rel = "noopener noreferrer";
    card.setAttribute("aria-label", `Open ${container.name} in a new tab`);
  }

  const top = document.createElement("div");
  top.className = "card-top";
  const badge = document.createElement("span");
  badge.className = `state-badge${isRunning ? " is-running" : ""}`;
  const badgeDot = document.createElement("span");
  badgeDot.className = "status-dot";
  badgeDot.setAttribute("aria-hidden", "true");
  const badgeText = document.createElement("span");
  badgeText.textContent = isRunning ? "Running" : container.state;
  badge.append(badgeDot, badgeText);

  const glyph = document.createElement("span");
  glyph.className = "app-glyph";
  glyph.setAttribute("aria-hidden", "true");
  glyph.textContent = container.name.slice(0, 1).toUpperCase();
  top.append(badge, glyph);

  const name = document.createElement("h3");
  name.textContent = container.name;
  const image = document.createElement("p");
  image.className = "image-name";
  image.textContent = container.image;

  const bottom = document.createElement("div");
  bottom.className = "card-bottom";
  const port = document.createElement("span");
  port.className = "port-label";
  port.textContent = container.port ? `PORT ${container.port}` : "NO PUBLISHED PORT";
  const arrow = document.createElement("span");
  arrow.className = "card-arrow";
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = href ? "↗" : "·";
  bottom.append(port, arrow);

  card.append(top, name, image, bottom);
  return card;
}

function render() {
  const query = filterElement.value.trim().toLowerCase();
  const visible = containers.filter((container) => {
    const matchesQuery = `${container.name} ${container.group} ${container.image}`.toLowerCase().includes(query);
    return matchesQuery && (!webUiFilterElement.checked || appHref(container) !== null);
  });
  const grouped = new Map();
  visible.forEach((container) => {
    if (!grouped.has(container.group)) grouped.set(container.group, []);
    grouped.get(container.group).push(container);
  });

  groupsElement.replaceChildren();
  if (!visible.length) {
    const empty = document.createElement("div");
    empty.className = "message glass";
    empty.textContent = containers.length
      ? webUiFilterElement.checked
        ? "No Web UI apps match your filters."
        : "No apps match your search."
      : "No Docker containers found yet.";
    groupsElement.append(empty);
    return;
  }

  grouped.forEach((items, title) => {
    const section = document.createElement("section");
    section.className = "app-group";
    const heading = document.createElement("div");
    heading.className = "group-heading";
    const name = document.createElement("h3");
    name.textContent = title;
    const count = document.createElement("span");
    count.textContent = String(items.length).padStart(2, "0");
    heading.append(name, count);
    const grid = document.createElement("div");
    grid.className = "app-grid";
    items.forEach((item) => grid.append(renderCard(item)));
    section.append(heading, grid);
    groupsElement.append(section);
  });
}

async function refresh() {
  if (document.hidden) return;
  try {
    const response = await fetch("/api/containers", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Container discovery failed");

    containers = result.containers;
    countElement.textContent = String(containers.length).padStart(2, "0");
    runningElement.textContent = String(containers.filter((item) => item.state === "running").length).padStart(2, "0");
    stateElement.replaceChildren();
    const dot = document.createElement("span");
    dot.className = "status-dot";
    dot.setAttribute("aria-hidden", "true");
    stateElement.append(dot, document.createTextNode(" Live"));
    stateElement.classList.remove("is-error");
    groupsElement.setAttribute("aria-busy", "false");
    render();
  } catch (error) {
    stateElement.replaceChildren();
    const dot = document.createElement("span");
    dot.className = "status-dot";
    dot.setAttribute("aria-hidden", "true");
    stateElement.append(dot, document.createTextNode(" Offline"));
    stateElement.classList.add("is-error");
    groupsElement.setAttribute("aria-busy", "false");
    groupsElement.replaceChildren();
    const message = document.createElement("div");
    message.className = "message glass error-message";
    message.textContent = error.message;
    groupsElement.append(message);
  }
}

filterElement.addEventListener("input", render);
webUiFilterElement.addEventListener("change", render);
document.addEventListener("visibilitychange", refresh);
window.setInterval(refresh, refreshInterval);

const themeToggle = document.querySelector("#theme-toggle");
themeToggle.addEventListener("click", () => {
  const current = document.documentElement.dataset.theme
    || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("docker-field-theme", next);
});

const savedTheme = localStorage.getItem("docker-field-theme");
if (savedTheme === "light" || savedTheme === "dark") {
  document.documentElement.dataset.theme = savedTheme;
}

refresh();
