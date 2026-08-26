/** Lista de grupos y creación de grupos y personas. */
import { useState } from "react";
import { Link } from "react-router-dom";

import { JButton, JCard, JCheckbox, JDialog, JInput, toast } from "../ui/jelly";
import { EmptyState, Field, PageHeader, SectionTitle } from "../components/common";
import { formatEurSigned } from "../lib/money";
import { useGroups, usePeople, useStore } from "../store/useStore";
import { useAllGroupBalances } from "./groupBalances";

const EMOJIS = ["🏠", "✈️", "🎉", "🍽️", "🚗", "⛰️", "🏖️", "👥"];

export function Groups() {
  const groups = useGroups();
  const people = usePeople();
  const addGroup = useStore((state) => state.addGroup);
  const addPerson = useStore((state) => state.addPerson);
  const myPersonId = useStore((state) => state.settings.myPersonId);
  const balances = useAllGroupBalances();

  const [groupDialog, setGroupDialog] = useState(false);
  const [personDialog, setPersonDialog] = useState(false);

  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState(EMOJIS[0]);
  const [members, setMembers] = useState<string[]>([]);
  const [personName, setPersonName] = useState("");

  const others = people.filter((person) => person.id !== myPersonId);

  const resetGroupForm = () => {
    setName("");
    setEmoji(EMOJIS[0]);
    setMembers([]);
  };

  const createGroup = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast("Ponle un nombre al grupo", "warning");
      return;
    }
    addGroup({ name: trimmed, emoji, memberIds: members });
    resetGroupForm();
    setGroupDialog(false);
    toast(`Grupo "${trimmed}" creado`, "success");
  };

  const createPerson = () => {
    const trimmed = personName.trim();
    if (!trimmed) return;
    const person = addPerson({ name: trimmed });
    // Se marca ya para el grupo que se está creando: es lo que se venía a hacer.
    setMembers((current) => [...current, person.id]);
    setPersonName("");
    setPersonDialog(false);
    toast(`${trimmed} añadido`, "success");
  };

  return (
    <>
      <PageHeader
        title="Grupos"
        subtitle="Reparte gastos con quien quieras"
        action={<JButton onClick={() => setGroupDialog(true)}>Nuevo</JButton>}
      />

      {groups.length === 0 ? (
        <JCard>
          <EmptyState
            emoji="👥"
            title="Todavía no tienes grupos"
            hint="Un grupo es un piso, un viaje o una cena: metes los gastos y Pelafly calcula quién debe qué a quién."
          />
        </JCard>
      ) : (
        <div className="list">
          {groups.map((group) => {
            const balance = balances[group.id] ?? 0;
            return (
              <Link key={group.id} to={`/grupos/${group.id}`} className="list__item">
                <span className="list__emoji" aria-hidden="true">
                  {group.emoji}
                </span>
                <span className="list__body">
                  <span className="list__title">{group.name}</span>
                  <span className="list__meta">
                    {group.memberIds.length} persona{group.memberIds.length === 1 ? "" : "s"}
                    {group.note ? ` · ${group.note}` : ""}
                  </span>
                </span>
                <span
                  className={`amount ${balance > 0 ? "amount--positive" : balance < 0 ? "amount--negative" : "muted"}`}
                >
                  {balance === 0 ? "En paz" : formatEurSigned(balance)}
                </span>
              </Link>
            );
          })}
        </div>
      )}

      <SectionTitle>Personas</SectionTitle>
      <div className="list">
        {people.map((person) => (
          <div className="list__item list__item--static" key={person.id}>
            <span className="list__emoji" aria-hidden="true">
              {person.emoji}
            </span>
            <span className="list__body">
              <span className="list__title">{person.name}</span>
              {person.isMe && <span className="list__meta">Tú</span>}
            </span>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 12 }}>
        <JButton variant="platinum" block onClick={() => setPersonDialog(true)}>
          Añadir persona
        </JButton>
      </div>

      <JDialog open={groupDialog} onClose={() => setGroupDialog(false)} label="Nuevo grupo">
        <div className="dialog-body form">
          <h2 className="dialog-title">Nuevo grupo</h2>

          <Field label="Nombre">
            <JInput value={name} onValueChange={setName} placeholder="Piso, viaje a Roma..." />
          </Field>

          <Field label="Icono">
            <div className="row row--wrap" style={{ gap: 6 }}>
              {EMOJIS.map((candidate) => (
                <button
                  key={candidate}
                  type="button"
                  onClick={() => setEmoji(candidate)}
                  aria-pressed={candidate === emoji}
                  style={{
                    width: 44,
                    height: 44,
                    fontSize: 20,
                    cursor: "pointer",
                    borderRadius: 14,
                    background:
                      candidate === emoji
                        ? "var(--jelly-color-background-accent)"
                        : "var(--jelly-color-background-muted)",
                    border: "1px solid var(--jelly-color-border-default)",
                  }}
                >
                  {candidate}
                </button>
              ))}
            </div>
          </Field>

          <Field label="Quién está en el grupo">
            {others.length === 0 ? (
              <p className="small muted">
                Solo estás tú. Añade personas y podrás repartir gastos con ellas.
              </p>
            ) : (
              <div className="stack--tight stack">
                {others.map((person) => (
                  <JCheckbox
                    key={person.id}
                    checked={members.includes(person.id)}
                    onCheckedChange={(checked) =>
                      setMembers((current) =>
                        checked
                          ? [...current, person.id]
                          : current.filter((id) => id !== person.id),
                      )
                    }
                  >
                    {person.emoji} {person.name}
                  </JCheckbox>
                ))}
              </div>
            )}
            <p className="small muted">Tú entras siempre en tus propios grupos.</p>
          </Field>

          <div className="form__actions">
            <JButton variant="platinum" onClick={() => setGroupDialog(false)}>
              Cancelar
            </JButton>
            <JButton onClick={createGroup}>Crear</JButton>
          </div>
        </div>
      </JDialog>

      <JDialog open={personDialog} onClose={() => setPersonDialog(false)} label="Añadir persona">
        <div className="dialog-body form">
          <h2 className="dialog-title">Añadir persona</h2>
          <Field label="Nombre">
            <JInput value={personName} onValueChange={setPersonName} placeholder="Ana, Bruno..." />
          </Field>
          <p className="small muted">
            No necesita tener la app: por ahora los datos son solo tuyos y viven en este móvil.
          </p>
          <div className="form__actions">
            <JButton variant="platinum" onClick={() => setPersonDialog(false)}>
              Cancelar
            </JButton>
            <JButton onClick={createPerson}>Añadir</JButton>
          </div>
        </div>
      </JDialog>
    </>
  );
}
