import React from 'react';
import { X } from 'lucide-react';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
    >
      <div className="relative max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#D4A843]/30 bg-[#10291D] p-6 text-[#F7F4EC] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <h2 id="rules-modal-title" className="font-display text-2xl font-bold text-[#F5C542]">
              Reglamento Oficial del Truco Venezolano
            </h2>
            <p className="mt-1 text-sm text-[#C7D2CC]">
              Partida a 24 puntos: 12 Malas (0–12) y 12 Buenas (13–24).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar reglamento"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 text-[#F7F4EC] transition-colors hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 grid gap-6 md:grid-cols-2 text-sm leading-relaxed text-[#E3ECE7]">
          <section className="space-y-2">
            <h3 className="font-display text-base font-semibold text-[#F5C542]">
              1. La Vira, Perico y Perica
            </h3>
            <p>
              Se reparten 3 cartas y se voltea <strong>La Vira</strong> al centro, definiendo la pinta que manda.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-[#CBD8D1]">
              <li>
                <strong>Perico:</strong> El 11 (Caballo) de la pinta de la Vira. Es la carta más fuerte.
              </li>
              <li>
                <strong>Perica:</strong> El 10 (Sota) de la pinta de la Vira. Segunda carta más fuerte.
              </li>
              <li>
                <strong>Sustitución:</strong> Si la Vira es un 11 o un 10, su lugar como Perico o Perica lo toma el 12 (Rey) de esa pinta.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h3 className="font-display text-base font-semibold text-[#F5C542]">
              2. Jerarquía de Cartas (Mayor a Menor)
            </h3>
            <ol className="list-decimal space-y-0.5 pl-5 text-xs text-[#CBD8D1]">
              <li>Perico (11 de la Vira)</li>
              <li>Perica (10 de la Vira)</li>
              <li>Espadilla (1 de Espadas) y Bastillo (1 de Bastos)</li>
              <li>7 de Espadas y 7 de Oros</li>
              <li>Los Tres (3) y Los Dos (2)</li>
              <li>Ases falsos (1 de Copas y 1 de Oros)</li>
              <li>Negras / Figuras (12, 11, 10)</li>
              <li>Sietes falsos (7 de Copas y 7 de Bastos)</li>
              <li>Seis (6), Cincos (5) y Cuatros (4)</li>
            </ol>
          </section>

          <section className="space-y-2">
            <h3 className="font-display text-base font-semibold text-[#F5C542]">
              3. Envido Abierto (Máximo 37 pts)
            </h3>
            <p>
              Solo se canta en la primera baza antes de jugar carta. Suma dos cartas de la misma pinta + 20 (figuras valen 0).
            </p>
            <p className="text-[#CBD8D1]">
              <strong>Perico (30)</strong> y <strong>Perica (29)</strong> ligan con cualquier carta (Perico + 7 = 37 pts). Puedes envidar 2 pts, elegir cualquier cantidad personalizada o cantar <strong>Falta Envido</strong> (puntos que le faltan al líder para 12 en Malas o 24 en Buenas).
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-display text-base font-semibold text-[#F5C542]">
              4. La Flor y Salir a Ley
            </h3>
            <p className="text-[#CBD8D1]">
              Tienes Flor con 3 cartas de la misma pinta, Perico/Perica + 2 de la misma pinta, o Perico + Perica + cualquier carta (vale 3 pts, subible a Contraflor / Al Resto).
            </p>
            <p className="text-[#CBD8D1]">
              <strong>Salir a Ley:</strong> Puedes ocultar tu Flor en la 1.ª baza para que tu compañero dispute Envido normalmente, y cantarla obligatoriamente como <strong>Flor (A Ley)</strong> antes de tirar tu 2.ª carta.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-display text-base font-semibold text-[#F5C542]">
              5. Truco, Pasando y Pardas
            </h3>
            <p className="text-[#CBD8D1]">
              Escala: Sin cantar (1) · Truco (2) · Retruco (3) · Vale Nueve (9) · Vale Juego (24). Las cartas quedan apiladas frente a quien las jugó; al jugar <strong>Pasando</strong> volteas tu carta (vale 0, un 4 la mata). Si empata la 1.ª baza define la 2.ª; si empata la 2.ª gana quien ganó la 1.ª; triple empate gana el <strong>Mano</strong>.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-display text-base font-semibold text-[#F5C542]">
              6. Primera Carta Vista, Directivas y Consultas (2v2)
            </h3>
            <p className="text-[#CBD8D1]">
              Al repartir en 2v2 ves la primera carta que recibe tu compañero. Usa <strong>¡Voy!</strong> para que tu compañero busque ganar la ronda, <strong>Que pase</strong> para que juegue volteado, o <strong>Consultar Juego / Envido</strong> para coordinarse en mesa.
            </p>
          </section>
        </div>

        <div className="mt-6 flex justify-end border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#D4A843] px-5 py-2.5 text-sm font-semibold text-[#0D2117] transition-colors hover:bg-[#E2B957]"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
