import React, { useEffect, useState, useRef, useCallback } from "react";
import styles from "./chatPositionBar.module.less";

interface ChatPositionBarProps {
  chatContainerRef?: React.RefObject<HTMLDivElement | null>;
}

const MESSAGE_SELECTOR = '[class*="bubble-end"]';

const ChatPositionBar: React.FC<ChatPositionBarProps> = ({ chatContainerRef }) => {
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [hoveredIndex, setHoveredIndex] = useState<number>(-1);
  const [messageCount, setMessageCount] = useState(0);
  const messageElementsRef = useRef<Element[]>([]);
  const rafRef = useRef<number | null>(null);
  const isUserClickingRef = useRef<boolean>(false);
  const scrollTimeoutRef = useRef<number | null>(null);

  const getMessageElements = useCallback((): Element[] => {
    const container = chatContainerRef?.current;
    if (!container) return [];
    const raw = Array.from(container.querySelectorAll(MESSAGE_SELECTOR)).filter(
      (el) => {
        const style = window.getComputedStyle(el);
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          el.tagName !== "INPUT" &&
          el.tagName !== "TEXTAREA"
        );
      },
    );

    const sorted = [...raw].sort(
      (a, b) =>
        a.getBoundingClientRect().top - b.getBoundingClientRect().top,
    );

    const result: Element[] = [];
    let lastCenter = -Infinity;
    for (const el of sorted) {
      const rect = el.getBoundingClientRect();
      const center = (rect.top + rect.bottom) / 2;
      if (center - lastCenter > 20) {
        result.push(el);
        lastCenter = center;
      }
    }
    return result;
  }, [chatContainerRef]);

  const scrollToMessage = useCallback((index: number) => {
    const target = messageElementsRef.current[index];
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  const getScrollContainer = useCallback((): HTMLElement | null => {
    const container = chatContainerRef?.current;
    if (!container) return null;
    return container.querySelector<HTMLElement>('[class*="bubble-list-scroll"]');
  }, [chatContainerRef]);

  const updateActiveIndex = useCallback(() => {
    if (isUserClickingRef.current) return;

    const container = chatContainerRef?.current;
    if (!container) return;

    const elements = messageElementsRef.current;
    if (elements.length === 0) return;

    const scrollEl = container.querySelector<HTMLElement>(
      '[class*="bubble-list-scroll"]',
    );
    if (!scrollEl) return;

    const viewportRect = scrollEl.getBoundingClientRect();
    const viewportCenter = (viewportRect.top + viewportRect.bottom) / 2;

    let bestIndex = -1;
    let bestDistance = Infinity;

    for (let i = 0; i < elements.length; i++) {
      const el = elements[i];
      const rect = el.getBoundingClientRect();
      const elCenter = (rect.top + rect.bottom) / 2;

      if (rect.bottom < viewportRect.top || rect.top > viewportRect.bottom) {
        continue;
      }

      const distance = Math.abs(elCenter - viewportCenter);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = i;
      }
    }

    if (bestIndex === -1) {
      bestIndex = 0;
    }

    if (bestIndex !== -1 && bestIndex !== activeIndex) {
      setActiveIndex(bestIndex);
    }
  }, [chatContainerRef, activeIndex]);

  const handleScroll = useCallback(() => {
    if (isUserClickingRef.current) return;

    if (scrollTimeoutRef.current) {
      clearTimeout(scrollTimeoutRef.current);
    }

    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      updateActiveIndex();
    });
  }, [updateActiveIndex]);

  const refreshMessageElements = useCallback(() => {
    const elements = getMessageElements();
    messageElementsRef.current = elements;
    setMessageCount(elements.length);
    if (elements.length > 0 && activeIndex === -1) {
      setActiveIndex(elements.length - 1);
    }
  }, [getMessageElements, activeIndex]);

  useEffect(() => {
    const container = chatContainerRef?.current;
    if (!container) return;

    refreshMessageElements();

    const observer = new MutationObserver(() => {
      refreshMessageElements();
    });

    observer.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style"],
    });

    const scrollContainer = getScrollContainer();
    if (scrollContainer) {
      scrollContainer.addEventListener("scroll", handleScroll, { passive: true });
    }

    return () => {
      observer.disconnect();
      if (scrollContainer) {
        scrollContainer.removeEventListener("scroll", handleScroll);
      }
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
    };
  }, [chatContainerRef, refreshMessageElements, handleScroll, getScrollContainer]);

  const handleDotClick = (index: number) => {
    isUserClickingRef.current = true;
    setActiveIndex(index);
    scrollToMessage(index);

    if (scrollTimeoutRef.current) {
      clearTimeout(scrollTimeoutRef.current);
    }
    scrollTimeoutRef.current = window.setTimeout(() => {
      isUserClickingRef.current = false;
    }, 800);
  };

  if (messageCount === 0) {
    return null;
  }

  return (
    <div
      className={styles.positionBar}
      onMouseLeave={() => setHoveredIndex(-1)}
    >
      {Array.from({ length: messageCount }, (_, index) => (
        <button
          key={index}
          className={`${styles.dot} ${
            activeIndex === index ? styles.active : ""
          } ${hoveredIndex === index ? styles.hovered : ""}`}
          onClick={() => handleDotClick(index)}
          onMouseEnter={() => setHoveredIndex(index)}
          onMouseLeave={() => setHoveredIndex(-1)}
          title={`消息 ${index + 1} / ${messageCount}`}
        />
      ))}
    </div>
  );
};

export default ChatPositionBar;
