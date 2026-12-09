const menuToggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
const mobileNav = document.querySelector<HTMLElement>('[data-mobile-nav]');

menuToggle?.addEventListener('click', () => {
  const isOpen = menuToggle.getAttribute('aria-expanded') === 'true';
  menuToggle.setAttribute('aria-expanded', String(!isOpen));
  mobileNav?.toggleAttribute('hidden', isOpen);
});

const searchInputs = Array.from(document.querySelectorAll<HTMLInputElement>('[data-box-search]'));
const providerFilter = document.querySelector<HTMLSelectElement>('[data-provider-filter]');
const resultCount = document.querySelector<HTMLElement>('[data-results-count]');
const emptyResults = document.querySelector<HTMLElement>('[data-empty-results]');
const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-home-card], [data-box-card]'));
let searchTerm = new URLSearchParams(window.location.search).get('q')?.trim().toLocaleLowerCase('pt-BR') ?? '';

for (const input of searchInputs) {
  if (searchTerm) input.value = searchTerm;
  input.addEventListener('input', () => {
    searchTerm = input.value.trim().toLocaleLowerCase('pt-BR');
    for (const sibling of searchInputs) {
      if (sibling !== input) sibling.value = input.value;
    }
    renderCatalog();
  });
}

providerFilter?.addEventListener('change', renderCatalog);

function renderCatalog() {
  let visibleCount = 0;
  const selectedProvider = providerFilter?.value ?? 'all';

  for (const card of cards) {
    const searchText = (card.dataset.search ?? card.textContent ?? '').toLocaleLowerCase('pt-BR');
    const providers = (card.dataset.provider ?? '').split(/\s+/).filter(Boolean);
    const matchesSearch = !searchTerm || searchText.includes(searchTerm);
    const matchesProvider = selectedProvider === 'all' || providers.includes(selectedProvider);
    const isVisible = matchesSearch && matchesProvider;
    card.hidden = !isVisible;
    if (isVisible) visibleCount += 1;
  }

  if (resultCount) resultCount.textContent = String(visibleCount);
  emptyResults?.toggleAttribute('hidden', visibleCount > 0);
}

renderCatalog();

document.querySelector<HTMLButtonElement>('[data-clear-filters]')?.addEventListener('click', () => {
  searchTerm = '';
  for (const input of searchInputs) input.value = '';
  if (providerFilter) providerFilter.value = 'all';
  renderCatalog();
});

document.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement;
  if (event.key === '/' && !['INPUT', 'TEXTAREA'].includes(target.tagName) && !target.isContentEditable) {
    event.preventDefault();
    searchInputs.at(-1)?.focus();
  }
});

document.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((button) => {
  button.addEventListener('click', async () => {
    const value = button.dataset.copy;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      button.textContent = 'Copiado';
      window.setTimeout(() => { button.innerHTML = '<span aria-hidden="true">⧉</span> Copiar'; }, 1800);
    } catch {
      button.textContent = 'Selecione e copie';
    }
  });
});
