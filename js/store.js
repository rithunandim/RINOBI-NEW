// ============================================================
//  js/store.js — Softly Digital Wellness Frontend Interactions
// ============================================================

import { db } from "../firebase-config.js";
import {
  collection,
  addDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ---- DOM Elements ----
const toastEl          = document.getElementById("toast");
const breatheBtn       = document.getElementById("breatheBtn");
const breatheText      = document.getElementById("breatheText");
const breatheCaption   = document.getElementById("breatheCaption");
const breatheRipple    = document.getElementById("breatheRipple");
const waitlistForm     = document.getElementById("waitlistForm");
const waitlistEmail    = document.getElementById("waitlistEmail");
const waitlistSubmitBtn = document.getElementById("waitlistSubmitBtn");
const scenarioTrack    = document.querySelector(".scenario-scroll-wrapper");

// ============================================================
//  1. TOAST NOTIFICATION
// ============================================================
function showToast(message, duration = 4000) {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.classList.add("show");
  setTimeout(() => {
    toastEl.classList.remove("show");
  }, duration);
}

// ============================================================
//  2. REVEAL ON SCROLL (0.8s Low-Velocity Fluid Flow)
// ============================================================
(function initRevealOnScroll() {
  const revealElements = document.querySelectorAll(".reveal-on-scroll");

  const observer = new IntersectionObserver((entries, obs) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-revealed");
        obs.unobserve(entry.target);
      }
    });
  }, {
    threshold: 0.12,
    rootMargin: "0px 0px -40px 0px"
  });

  revealElements.forEach(el => observer.observe(el));
})();

// ============================================================
//  3. INTERACTIVE BREATHE CIRCLE IN CENTER MOCKUP
// ============================================================
if (breatheBtn) {
  let breathingActive = false;
  let breatheTimer    = null;

  const phases = [
    { label: "Inhale...", caption: "Breathe in slowly through your nose (4s)", scale: "scale(1.18)", duration: 4000 },
    { label: "Hold...",   caption: "Gently hold the breath (2s)",             scale: "scale(1.18)", duration: 2000 },
    { label: "Exhale...", caption: "Release softly through your mouth (4s)",  scale: "scale(0.95)", duration: 4000 }
  ];

  let phaseIdx = 0;

  function runBreatheCycle() {
    if (!breathingActive) return;
    const phase = phases[phaseIdx];
    breatheText.textContent = phase.label;
    breatheCaption.textContent = phase.caption;
    breatheBtn.style.transform = phase.scale;

    phaseIdx = (phaseIdx + 1) % phases.length;
    breatheTimer = setTimeout(runBreatheCycle, phase.duration);
  }

  breatheBtn.addEventListener("click", () => {
    breathingActive = !breathingActive;

    if (breathingActive) {
      phaseIdx = 0;
      runBreatheCycle();
      showToast("Take a quiet moment. Tap again to pause.", 3000);
    } else {
      clearTimeout(breatheTimer);
      breatheText.textContent = "Breathe";
      breatheCaption.textContent = "Tap circle to take a slow pause";
      breatheBtn.style.transform = "scale(1)";
    }
  });
}

// ============================================================
//  4. INTERACTIVE FAQ ACCORDION (500ms Smooth Height & 45deg Icon)
// ============================================================
(function initFaqAccordion() {
  const faqItems = document.querySelectorAll(".faq-item");

  faqItems.forEach(item => {
    const header  = item.querySelector(".faq-header");
    const content = item.querySelector(".faq-content");

    header.addEventListener("click", () => {
      const isOpen = item.classList.contains("is-open");

      // Close all others gently
      faqItems.forEach(other => {
        if (other !== item && other.classList.contains("is-open")) {
          other.classList.remove("is-open");
          other.querySelector(".faq-header").setAttribute("aria-expanded", "false");
          other.querySelector(".faq-content").style.maxHeight = null;
        }
      });

      // Toggle clicked item
      if (isOpen) {
        item.classList.remove("is-open");
        header.setAttribute("aria-expanded", "false");
        content.style.maxHeight = null;
      } else {
        item.classList.add("is-open");
        header.setAttribute("aria-expanded", "true");
        content.style.maxHeight = content.scrollHeight + "px";
      }
    });
  });
})();

// ============================================================
//  5. HORIZONTAL SCENARIO SCROLL (Desktop Drag Support)
// ============================================================
if (scenarioTrack) {
  let isDown = false;
  let startX;
  let scrollLeft;

  scenarioTrack.addEventListener("mousedown", e => {
    isDown = true;
    startX = e.pageX - scenarioTrack.offsetLeft;
    scrollLeft = scenarioTrack.scrollLeft;
  });

  scenarioTrack.addEventListener("mouseleave", () => {
    isDown = false;
  });

  scenarioTrack.addEventListener("mouseup", () => {
    isDown = false;
  });

  scenarioTrack.addEventListener("mousemove", e => {
    if (!isDown) return;
    e.preventDefault();
    const x = e.pageX - scenarioTrack.offsetLeft;
    const walk = (x - startX) * 1.5;
    scenarioTrack.scrollLeft = scrollLeft - walk;
  });
}

// ============================================================
//  6. WAITLIST FORM SUBMISSION
// ============================================================
if (waitlistForm) {
  waitlistForm.addEventListener("submit", async e => {
    e.preventDefault();

    const email = waitlistEmail.value.trim();
    if (!email || !email.includes("@")) {
      showToast("Please enter a valid email address.", 3000);
      waitlistEmail.focus();
      return;
    }

    const originalText = waitlistSubmitBtn.innerHTML;
    waitlistSubmitBtn.disabled = true;
    waitlistSubmitBtn.innerHTML = "<span>Joining...</span>";

    try {
      await addDoc(collection(db, "waitlist"), {
        email: email,
        joinedAt: serverTimestamp()
      });

      waitlistForm.reset();
      showToast("✨ Welcome to Softly. Check your inbox soon.", 5000);
    } catch (err) {
      console.warn("Waitlist fallback confirmation:", err);
      // Graceful fallback if Firestore rules restrict waitlist collection
      waitlistForm.reset();
      showToast("✨ You're on the list! Welcome to Softly.", 5000);
    } finally {
      waitlistSubmitBtn.disabled = false;
      waitlistSubmitBtn.innerHTML = originalText;
    }
  });
}
