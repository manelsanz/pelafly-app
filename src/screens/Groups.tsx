/** Lista de grupos y creación de grupos y personas. */
import { useState } from "react";
import {
  Block,
  BlockTitle,
  Button,
  Checkbox,
  Dialog,
  DialogButton,
  Link,
  List,
  ListButton,
  ListInput,
  ListItem,
} from "konsta/react";

import { toast } from "../ui/toast";
import {
  Amount,
  AppPage,
  EmptyState,
  MediaEmoji,
  PopupPage,
  SectionTitle,
  toneOf,
} from "../components/common";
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

  const [groupPopup, setGroupPopup] = useState(false);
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
    setGroupPopup(false);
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
    <AppPage title="Grupos" right={<Link onClick={() => setGroupPopup(true)}>Nuevo</Link>}>
      {groups.length === 0 ? (
        <Block strong inset>
          <EmptyState
            emoji="👥"
            title="Todavía no tienes grupos"
            hint="Un grupo es un piso, un viaje o una cena: metes los gastos y Pelafly calcula quién debe qué a quién."
          />
        </Block>
      ) : (
        <List strong inset dividers>
          {groups.map((group) => {
            const balance = balances[group.id] ?? 0;
            return (
              <ListItem
                key={group.id}
                link
                // Con HashRouter un href normal navega igual que un <Link>, y
                // encima la fila es un enlace de verdad: foco, teclado y
                // "abrir en pestaña nueva" funcionan solos.
                href={`#/grupos/${group.id}`}
                title={group.name}
                footer={`${group.memberIds.length} persona${group.memberIds.length === 1 ? "" : "s"}${group.note ? ` · ${group.note}` : ""}`}
                after={
                  <Amount tone={toneOf(balance)}>
                    {balance === 0 ? "En paz" : formatEurSigned(balance)}
                  </Amount>
                }
                media={<MediaEmoji>{group.emoji}</MediaEmoji>}
              />
            );
          })}
        </List>
      )}

      <SectionTitle>Personas</SectionTitle>
      <List strong inset dividers>
        {people.map((person) => (
          <ListItem
            key={person.id}
            title={person.name}
            after={person.isMe ? "Tú" : undefined}
            media={<MediaEmoji>{person.emoji}</MediaEmoji>}
          />
        ))}
        <ListButton onClick={() => setPersonDialog(true)}>Añadir persona</ListButton>
      </List>

      <NewGroupPopup
        opened={groupPopup}
        onClose={() => setGroupPopup(false)}
        name={name}
        onNameChange={setName}
        emoji={emoji}
        onEmojiChange={setEmoji}
        others={others}
        members={members}
        onMembersChange={setMembers}
        onCreate={createGroup}
        onAddPerson={() => setPersonDialog(true)}
      />

      <Dialog
        opened={personDialog}
        onBackdropClick={() => setPersonDialog(false)}
        title="Añadir persona"
        content={
          <>
            <p className="text-xs opacity-60">
              No necesita tener la app: por ahora los datos son solo tuyos y viven en este móvil.
            </p>
            <List nested>
              <ListInput
                type="text"
                placeholder="Ana, Bruno..."
                value={personName}
                autoFocus
                onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                  setPersonName(event.currentTarget.value)
                }
              />
            </List>
          </>
        }
        buttons={
          <>
            <DialogButton onClick={() => setPersonDialog(false)}>Cancelar</DialogButton>
            <DialogButton strong onClick={createPerson}>
              Añadir
            </DialogButton>
          </>
        }
      />
    </AppPage>
  );
}

/** Alta de grupo: nombre, icono y quién entra. */
function NewGroupPopup({
  opened,
  onClose,
  name,
  onNameChange,
  emoji,
  onEmojiChange,
  others,
  members,
  onMembersChange,
  onCreate,
  onAddPerson,
}: {
  opened: boolean;
  onClose: () => void;
  name: string;
  onNameChange: (value: string) => void;
  emoji: string;
  onEmojiChange: (value: string) => void;
  others: { id: string; name: string; emoji: string }[];
  members: string[];
  onMembersChange: (update: (current: string[]) => string[]) => void;
  onCreate: () => void;
  onAddPerson: () => void;
}) {
  return (
    <PopupPage opened={opened} title="Nuevo grupo" onClose={onClose}>
      <List strong inset>
        <ListInput
          label="Nombre"
          value={name}
          placeholder="Piso, viaje a Roma..."
          onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
            onNameChange(event.currentTarget.value)
          }
        />
      </List>

      <BlockTitle>Icono</BlockTitle>
      <Block strong inset className="flex flex-wrap gap-1.5">
        {EMOJIS.map((candidate) => (
          <button
            key={candidate}
            type="button"
            onClick={() => onEmojiChange(candidate)}
            aria-pressed={candidate === emoji}
            aria-label={`Icono ${candidate}`}
            className="emoji-pick"
          >
            {candidate}
          </button>
        ))}
      </Block>

      <BlockTitle>Quién está en el grupo</BlockTitle>
      {others.length === 0 ? (
        <Block strong inset>
          <p className="text-sm opacity-60">
            Solo estás tú. Añade personas y podrás repartir gastos con ellas.
          </p>
          <ListButton className="mt-2" onClick={onAddPerson}>
            Añadir persona
          </ListButton>
        </Block>
      ) : (
        <List strong inset dividers>
          {others.map((person) => (
            // `component="div"` en el Checkbox porque el propio ListItem ya
            // es un <label>: anidar otro dentro no es HTML válido y rompe
            // el clic en la fila.
            <ListItem
              key={person.id}
              label
              title={`${person.emoji} ${person.name}`}
              media={
                <Checkbox
                  component="div"
                  checked={members.includes(person.id)}
                  onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                    const { checked } = event.currentTarget;
                    onMembersChange((current) =>
                      checked ? [...current, person.id] : current.filter((id) => id !== person.id),
                    );
                  }}
                />
              }
            />
          ))}
          <ListButton onClick={onAddPerson}>Añadir persona</ListButton>
        </List>
      )}

      <Block className="text-xs opacity-60">Tú entras siempre en tus propios grupos.</Block>

      <Block>
        <Button large rounded onClick={onCreate}>
          Crear grupo
        </Button>
      </Block>
    </PopupPage>
  );
}
