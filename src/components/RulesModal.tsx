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
              3. Envido Abierto (Se muestra al finalizar la mano)
            </h3>
            <p>
              Se canta solo en la 1.ª baza antes de jugar carta, sin decir cuántos puntos tienes. Suma dos cartas de la misma pinta + 20 (figuras valen 0). Los puntos de envite se revelan y definen al terminar la mano.
            </p>
            <p className="text-[#CBD8D1]">
              <strong>Perico (30)</strong> y <strong>Perica (29)</strong> ligan con cualquier carta (Perico + 7 = 37 pts). Gana el envite mayor, o la Flor si hay.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-display text-base font-semibold text-[#F5C542]">
              4. La Flor, Más a Ley y Envido de Flor
            </h3>
            <p className="text-[#CBD8D1]">
              Tienes Flor con 3 cartas de la misma pinta, Perico/Perica + 2 de la misma pinta, o Perico + Perica + cualquier carta. <strong>El Pie no puede salir A Ley:</strong> si no canta su Flor, se pierde y no se paga. Si alguien canta Flor, la única forma de envidar es teniendo otra Flor (<em>Tengo Flor y la mía envidada</em>, <em>Con Flor Quiero y Envido / X más</em> o <em>al Resto</em>). Al envidar una Flor, la otra puede querer, aumentar o decir <strong>«No quiero, la mía es chica»</strong>.
            </p>
            <p className="text-[#CBD8D1]">
              <strong>Salir A Ley y Más a Ley:</strong> No requiere tener Flor; puedes jugar Truco y Envido igual. Si un rival sale A Ley y tienes Flor (sin ser El Pie), puedes responder <em>Más a Ley juego</em>, <em>Más a Ley juego y Envido</em> o cantar <em>Tengo Flor y la mía envidada</em>. Quien reserve Flor A Ley debe cantarla antes de jugar su 2.ª carta; si juega la 2.ª carta sin cantarla, la Flor se quema y no se paga.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-display text-base font-semibold text-[#F5C542]">
              5. Sentido Anti-Reloj, Truco y Pasando
            </h3>
            <p className="text-[#CBD8D1]">
              Se reparte y se juega en <strong>sentido anti-reloj</strong> (la Vira queda a la derecha del repartidor señalando al Mano). Escala: Sin cantar (1) · Truco (3) · Retruco (6) · Vale Nueve (9) · La Falta. La 1.ª carta de cada jugador siempre va visible; la 2.ª y 3.ª carta de cualquier jugador pueden jugarse volteadas (pasando). Al finalizar la mano, si hubo envite querido o flor, se muestran las cartas del envite/flor de ambos lados.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-display text-base font-semibold text-[#F5C542]">
              6. Señales y Consultas Privadas (2v2)
            </h3>
            <p className="text-[#CBD8D1]">
              Al repartir en 2v2 ves la primera carta que recibe tu compañero. Toca el nombre de tu compañero para pausarlo mientras eliges una consulta (<strong>¿Voy?</strong>, <strong>¿Qué tienes?</strong>, <strong>¿Envite?</strong>) o una seña (<strong>Voy</strong>, <strong>Juega alto/bajo</strong>, <strong>Pega Truco</strong> y combinaciones). Las respuestas de <strong>Envite</strong> y <strong>Truco</strong> y las señas son privadas entre compañeros.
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
