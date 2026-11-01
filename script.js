document.documentElement.classList.add("js-ready");

async function removeLegacyClubApp() {
  if ("serviceWorker" in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    const legacyRegistrations = registrations.filter((registration) =>
      [registration.active, registration.waiting, registration.installing]
        .some((worker) => worker && new URL(worker.scriptURL).origin === location.origin
          && new URL(worker.scriptURL).pathname.endsWith("/service-worker.js")),
    );
    await Promise.all(legacyRegistrations.map((registration) => registration.unregister()));
  }

  if ("caches" in window) {
    const cacheNames = await caches.keys();
    await Promise.all(
      cacheNames
        .filter((name) => name.startsWith("promessa-club"))
        .map((name) => caches.delete(name)),
    );
  }
}

removeLegacyClubApp().catch((error) => {
  console.error("Impossibile rimuovere la cache della precedente area Club.", error);
});

const menuToggle = document.querySelector("#menu-toggle");
const navigation = document.querySelector("#site-navigation");
const header = document.querySelector("#site-header");

function closeMenu() {
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "Apri il menu");
  navigation.classList.remove("is-open");
}

menuToggle.addEventListener("click", () => {
  const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
  menuToggle.setAttribute("aria-expanded", String(!isOpen));
  menuToggle.setAttribute("aria-label", isOpen ? "Apri il menu" : "Chiudi il menu");
  navigation.classList.toggle("is-open", !isOpen);
});

navigation.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", closeMenu);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && navigation.classList.contains("is-open")) {
    closeMenu();
    menuToggle.focus();
  }
});

let scrollFrame = 0;
function updateHeader() {
  scrollFrame = 0;
  header.classList.toggle("is-scrolled", window.scrollY > 24);
}

window.addEventListener("scroll", () => {
  if (!scrollFrame) scrollFrame = window.requestAnimationFrame(updateHeader);
}, { passive: true });
updateHeader();

const year = document.querySelector("#year");
year.textContent = String(new Date().getFullYear());

const revealElements = document.querySelectorAll(".reveal");
if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const revealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -35px 0px" });
  revealElements.forEach((element) => revealObserver.observe(element));
} else {
  revealElements.forEach((element) => element.classList.add("is-visible"));
}

const sectionLinks = new Map(
  [...navigation.querySelectorAll('a[href^="#"]')]
    .map((link) => [link.hash.slice(1), link]),
);
const observedSections = [...sectionLinks.keys()]
  .map((id) => document.getElementById(id))
  .filter(Boolean);

if ("IntersectionObserver" in window) {
  const sectionObserver = new IntersectionObserver((entries) => {
    const visibleSections = entries
      .filter((entry) => entry.isIntersecting)
      .sort((first, second) => second.intersectionRatio - first.intersectionRatio);
    if (!visibleSections.length) return;
    sectionLinks.forEach((link) => link.removeAttribute("aria-current"));
    sectionLinks.get(visibleSections[0].target.id)?.setAttribute("aria-current", "location");
  }, { rootMargin: "-20% 0px -65% 0px", threshold: [0, 0.2, 0.5] });
  observedSections.forEach((section) => sectionObserver.observe(section));
}

const lightbox = document.querySelector("#lightbox");
const lightboxImage = document.querySelector("#lightbox-image");
const lightboxCaption = document.querySelector("#lightbox-caption");
const lightboxCount = document.querySelector("#lightbox-count");
const galleryItems = [...document.querySelectorAll(".gallery-item")];
const lightboxClose = document.querySelector(".lightbox-close");
const lightboxPrevious = document.querySelector(".lightbox-prev");
const lightboxNext = document.querySelector(".lightbox-next");

if (
  lightbox instanceof HTMLDialogElement
  && lightboxImage instanceof HTMLImageElement
  && lightboxCaption
  && lightboxCount
  && lightboxClose
  && lightboxPrevious
  && lightboxNext
  && galleryItems.length
) {
  let currentGalleryIndex = 0;

  function showGalleryImage(index) {
    currentGalleryIndex = (index + galleryItems.length) % galleryItems.length;
    const item = galleryItems[currentGalleryIndex];
    const image = item.querySelector("img");
    const caption = item.querySelector(".gallery-overlay > span");

    if (!image) return;

    lightboxImage.src = image.currentSrc || image.src;
    lightboxImage.alt = image.alt;
    lightboxCaption.textContent = caption?.textContent?.trim() || image.alt;
    lightboxCount.textContent = `${currentGalleryIndex + 1} / ${galleryItems.length}`;
  }

  galleryItems.forEach((item, index) => {
    item.addEventListener("click", () => {
      showGalleryImage(index);
      lightbox.showModal();
    });
  });

  lightboxClose.addEventListener("click", () => lightbox.close());
  lightboxPrevious.addEventListener("click", () => showGalleryImage(currentGalleryIndex - 1));
  lightboxNext.addEventListener("click", () => showGalleryImage(currentGalleryIndex + 1));

  lightbox.addEventListener("click", (event) => {
    if (event.target === lightbox) lightbox.close();
  });

  lightbox.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      showGalleryImage(currentGalleryIndex - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      showGalleryImage(currentGalleryIndex + 1);
    }
  });
}

const mapLoadButton = document.querySelector(".map-load-button");
const contactMap = document.querySelector("#contact-map");

if (mapLoadButton instanceof HTMLButtonElement && contactMap instanceof HTMLIFrameElement) {
  mapLoadButton.addEventListener("click", () => {
    const mapUrl = contactMap.dataset.src;
    if (!mapUrl) {
      mapLoadButton.textContent = "Mappa non disponibile";
      mapLoadButton.disabled = true;
      return;
    }

    contactMap.src = mapUrl;
    contactMap.hidden = false;
    mapLoadButton.hidden = true;
    mapLoadButton.closest(".map-card")?.classList.add("is-map-loaded");
  });
}
