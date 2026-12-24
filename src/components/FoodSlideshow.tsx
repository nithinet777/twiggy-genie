"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";

const dishes = [
  {
    name: "Masala dosa",
    note: "Crispy, golden, and made for dipping.",
    detail: "A South Indian favorite",
    emoji: "🥞",
    theme: "dosa",
  },
  {
    name: "A comforting curry",
    note: "A little warmth makes any day better.",
    detail: "Your kind of comfort food",
    emoji: "🍛",
    theme: "curry",
  },
  {
    name: "Fresh and vibrant",
    note: "Bright, feel-good flavors in every bite.",
    detail: "Find a fresh favorite",
    emoji: "🥗",
    theme: "fresh",
  },
];

export function FoodSlideshow() {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % dishes.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [playing]);

  const changeSlide = (offset: number) => {
    setActive((current) => (current + offset + dishes.length) % dishes.length);
  };
  const dish = dishes[active]!;

  return (
    <section
      aria-label="Featured dishes"
      aria-roledescription="carousel"
      className={`food-carousel food-carousel--${dish.theme}`}
    >
      <div className="food-carousel-slide" key={dish.name}>
        <div className="food-carousel-art" aria-hidden="true">
          <span className="food-carousel-spark food-carousel-spark--one" />
          <span className="food-carousel-spark food-carousel-spark--two" />
          <span className="food-carousel-emoji">{dish.emoji}</span>
        </div>
        <div className="food-carousel-copy" aria-live="polite">
          <p className="food-carousel-kicker">{dish.detail}</p>
          <h2 className="font-display">{dish.name}</h2>
          <p className="food-carousel-note">{dish.note}</p>
        </div>
      </div>

      <div className="food-carousel-controls">
        <span className="food-carousel-count" aria-label={`Slide ${active + 1} of ${dishes.length}`}>
          {String(active + 1).padStart(2, "0")} <span>/</span> {String(dishes.length).padStart(2, "0")}
        </span>
        <div className="food-carousel-dots" role="group" aria-label="Choose a featured dish">
          {dishes.map((item, index) => (
            <button
              key={item.name}
              type="button"
              aria-label={`Show ${item.name}`}
              aria-pressed={active === index}
              className={`food-carousel-dot${active === index ? " is-active" : ""}`}
              onClick={() => setActive(index)}
            />
          ))}
        </div>
        <div className="food-carousel-actions">
          <button
            type="button"
            aria-label={playing ? "Pause slideshow" : "Play slideshow"}
            className="food-carousel-control"
            onClick={() => setPlaying((current) => !current)}
          >
            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </button>
          <button
            type="button"
            aria-label="Previous dish"
            className="food-carousel-control"
            onClick={() => changeSlide(-1)}
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Next dish"
            className="food-carousel-control"
            onClick={() => changeSlide(1)}
          >
            <ArrowRight aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
