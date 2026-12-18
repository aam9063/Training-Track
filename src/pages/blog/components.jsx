/**
 * Reusable typography components for blog articles.
 * Use these to write articles with consistent styling.
 *
 * Example usage in an article:
 *   import { P, H2, H3, UL, OL, LI, Strong, Blockquote } from './components';
 *
 *   export default function MyArticle() {
 *     return (
 *       <>
 *         <P>Introduction paragraph...</P>
 *         <H2>Section title</H2>
 *         <P>More text...</P>
 *         <UL>
 *           <LI><Strong>Point one:</Strong> explanation</LI>
 *           <LI><Strong>Point two:</Strong> explanation</LI>
 *         </UL>
 *       </>
 *     );
 *   }
 */

import { Link } from 'react-router-dom';

export function H2({ children }) {
  return (
    <h2 className="text-2xl sm:text-3xl font-bold text-ink mt-10 mb-4">
      {children}
    </h2>
  );
}

export function H3({ children }) {
  return (
    <h3 className="text-xl sm:text-2xl font-semibold text-ink mt-8 mb-3">
      {children}
    </h3>
  );
}

export function P({ children }) {
  return (
    <p className="text-ink-soft leading-relaxed mb-5 text-justify">
      {children}
    </p>
  );
}

export function Strong({ children }) {
  return <strong className="font-semibold text-ink">{children}</strong>;
}

export function UL({ children }) {
  return <ul className="list-disc pl-6 space-y-2 mb-6 text-ink-soft">{children}</ul>;
}

export function OL({ children }) {
  return <ol className="list-decimal pl-6 space-y-2 mb-6 text-ink-soft">{children}</ol>;
}

export function LI({ children }) {
  return <li className="leading-relaxed pl-1 text-justify">{children}</li>;
}

export function Blockquote({ children }) {
  return (
    <blockquote className="border-l-4 border-accent pl-5 py-3 my-8 bg-accent-surface rounded-r-lg">
      <p className="text-ink-soft italic text-lg">{children}</p>
    </blockquote>
  );
}

export function Divider() {
  return <hr className="my-8 border-line" />;
}

export function InternalLink({ to, children }) {
  return (
    <Link to={to} className="text-accent-strong font-medium hover:underline">
      {children}
    </Link>
  );
}

export function CTA({ text = 'Prueba Training Track gratis', href = '/register' }) {
  return (
    <div className="my-10 p-6 bg-accent-surface rounded-panel text-center">
      <p className="text-ink-soft mb-4 text-lg">{text}</p>
      <Link
        to={href}
        className="inline-flex px-6 py-3 bg-accent-strong hover:bg-accent-hover text-on-accent rounded-xl font-medium transition-colors"
      >
        Comenzar gratis
      </Link>
    </div>
  );
}

const STORAGE_BASE = 'https://lusirdkixfliydimemre.supabase.co/storage/v1/object/public/blog';

export function Img({ src, alt, caption }) {
  const url = src.startsWith('http') ? src : `${STORAGE_BASE}/${src}`;
  return (
    <figure className="my-8">
      <img
        src={url}
        alt={alt}
        loading="lazy"
        className="w-full rounded-2xl shadow-lg"
      />
      {caption && (
        <figcaption className="text-center text-sm text-ink-muted mt-3">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
