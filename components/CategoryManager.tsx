"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { TxType } from "@prisma/client";
import type { CategoryNode } from "@/lib/domain/categoryTree";
import type { ActionResult } from "@/lib/actions/defineAction";
import {
  createCategory,
  updateCategory,
  archiveCategory,
  deleteCategory,
} from "@/lib/actions/categories";
import { callAction } from "@/lib/client/callAction";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface CategoryManagerProps {
  expenseTree: CategoryNode[];
  incomeTree: CategoryNode[];
}

interface EditState {
  id: string;
  name: string;
  parentId: string | null;
  type: TxType;
}

interface FlatOption {
  id: string;
  name: string;
  depth: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Flatten a tree into a list for <select> options with depth info. */
function flattenTree(nodes: CategoryNode[], depth = 0): FlatOption[] {
  const result: FlatOption[] = [];
  for (const node of nodes) {
    result.push({ id: node.id, name: node.name, depth });
    result.push(...flattenTree(node.children, depth + 1));
  }
  return result;
}

// ---------------------------------------------------------------------------
// Tree row (recursive)
// ---------------------------------------------------------------------------

interface CategoryRowProps {
  node: CategoryNode;
  depth: number;
  onEdit: (node: CategoryNode, type: TxType) => void;
  onArchive: (id: string) => void;
  onDelete: (id: string, name: string) => void;
  type: TxType;
}

function CategoryRow({ node, depth, onEdit, onArchive, onDelete, type }: CategoryRowProps) {
  return (
    <>
      <li
        className="flex items-center gap-2 py-2 border-b border-border last:border-0"
        style={{ paddingLeft: `${depth * 1.25 + 0.5}rem` }}
      >
        {/* Icon */}
        <span className="text-lg leading-none w-6 text-center shrink-0">
          {node.icon ?? "📁"}
        </span>

        {/* Color swatch */}
        {node.color && (
          <span
            className="inline-block h-3 w-3 rounded-full shrink-0 border border-border"
            style={{ backgroundColor: node.color }}
            aria-hidden="true"
          />
        )}

        {/* Name */}
        <span className="flex-1 text-sm">{node.name}</span>

        {/* Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onEdit(node, type)}
            className="text-xs text-blue-600 hover:underline"
          >
            editar
          </button>
          <button
            type="button"
            onClick={() => onArchive(node.id)}
            className="text-xs text-muted-foreground hover:underline"
          >
            arquivar
          </button>
          <button
            type="button"
            onClick={() => onDelete(node.id, node.name)}
            className="text-xs text-red-400 hover:underline"
          >
            excluir
          </button>
        </div>
      </li>

      {/* Children */}
      {node.children.map((child) => (
        <CategoryRow
          key={child.id}
          node={child}
          depth={depth + 1}
          onEdit={onEdit}
          onArchive={onArchive}
          onDelete={onDelete}
          type={type}
        />
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Create form
// ---------------------------------------------------------------------------

interface CreateFormProps {
  expenseTree: CategoryNode[];
  incomeTree: CategoryNode[];
  onDone: () => void;
}

function CreateForm({ expenseTree, incomeTree, onDone }: CreateFormProps) {
  const router = useRouter();
  const [type, setType] = useState<TxType>("EXPENSE");
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const [icon, setIcon] = useState("");
  const [color, setColor] = useState("#6366f1");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const currentTree = type === "EXPENSE" ? expenseTree : incomeTree;
  const flatOptions = flattenTree(currentTree);

  function handleResult<T>(res: ActionResult<T>) {
    if (res.ok) {
      router.refresh();
      onDone();
    } else {
      setErrorMsg(res.error.message);
      setFieldErrors(res.error.fields ?? {});
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setFieldErrors({});
    try {
      const res = await callAction(() => createCategory({
        name,
        type,
        parentId: parentId || null,
        icon: icon || null,
        color: color || null,
      }));
      handleResult(res);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-xl border border-border bg-muted p-4"
    >
      <h3 className="text-sm font-semibold text-foreground">Nova categoria</h3>

      {errorMsg && (
        <div role="alert" aria-live="assertive" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMsg}</div>
      )}

      {/* Type */}
      <div>
        <label className="mb-1 block text-xs font-medium text-muted-foreground">Tipo</label>
        <select
          value={type}
          onChange={(e) => {
            setType(e.target.value as TxType);
            setParentId("");
          }}
          className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        >
          <option value="EXPENSE">Despesa</option>
          <option value="INCOME">Receita</option>
        </select>
      </div>

      {/* Name */}
      <div>
        <label className="mb-1 block text-xs font-medium text-muted-foreground">Nome</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex: Alimentação"
          required
          className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
        {fieldErrors["name"] && (
          <p className="mt-1 text-xs text-red-600">{fieldErrors["name"]}</p>
        )}
      </div>

      {/* Parent */}
      <div>
        <label className="mb-1 block text-xs font-medium text-muted-foreground">
          Categoria pai (opcional)
        </label>
        <select
          value={parentId}
          onChange={(e) => setParentId(e.target.value)}
          className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        >
          <option value="">— raiz —</option>
          {flatOptions.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {"  ".repeat(opt.depth)}
              {opt.name}
            </option>
          ))}
        </select>
      </div>

      {/* Icon + Color */}
      <div className="flex gap-3">
        <div className="flex-1">
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Ícone (emoji, opcional)
          </label>
          <input
            type="text"
            value={icon}
            onChange={(e) => setIcon(e.target.value)}
            placeholder="🍔"
            maxLength={4}
            className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">Cor</label>
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-[38px] w-12 cursor-pointer rounded-lg border border-border p-1"
          />
        </div>
      </div>

      <div className="flex gap-2 pt-1">
        <button
          type="submit"
          disabled={loading}
          className="flex-1 rounded-xl bg-blue-600 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? "Salvando..." : "Criar"}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="rounded-xl border border-border px-4 py-2 text-sm text-muted-foreground hover:bg-muted"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Edit sheet
// ---------------------------------------------------------------------------

interface EditSheetProps {
  editState: EditState;
  sameTypeTree: CategoryNode[];
  onDone: () => void;
}

function EditSheet({ editState, sameTypeTree, onDone }: EditSheetProps) {
  const router = useRouter();
  const [name, setName] = useState(editState.name);
  const [parentId, setParentId] = useState(editState.parentId ?? "");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Exclude the node being edited from parent options to avoid cycles
  const flatOptions = flattenTree(sameTypeTree).filter((o) => o.id !== editState.id);

  function handleResult<T>(res: ActionResult<T>) {
    if (res.ok) {
      router.refresh();
      onDone();
    } else {
      setErrorMsg(res.error.message);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await callAction(() => updateCategory({
        id: editState.id,
        name,
        parentId: parentId || null,
      }));
      handleResult(res);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/40"
        onClick={onDone}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Editar categoria"
        className="fixed bottom-0 left-0 right-0 z-50 rounded-t-2xl bg-card p-6 shadow-xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Editar categoria</h2>
          <button
            type="button"
            onClick={onDone}
            className="rounded-full p-1 text-muted-foreground hover:text-foreground"
            aria-label="Fechar"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {errorMsg && (
          <div role="alert" aria-live="assertive" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">Nome</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-foreground">
              Categoria pai (opcional)
            </label>
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">— raiz —</option>
              {flatOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {"  ".repeat(opt.depth)}
                  {opt.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? "Salvando..." : "Salvar alterações"}
          </button>
        </form>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function CategoryManager({ expenseTree, incomeTree }: CategoryManagerProps) {
  const router = useRouter();
  const [showCreate, setShowCreate] = useState(false);
  const [editState, setEditState] = useState<EditState | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  function handleEdit(node: CategoryNode, type: TxType) {
    setEditState({ id: node.id, name: node.name, parentId: node.parentId, type });
  }

  async function handleArchive(id: string) {
    if (!confirm("Arquivar esta categoria? Ela ficará oculta da lista.")) return;
    setActionError(null);
    const res = await callAction(() => archiveCategory({ id }));
    if (res.ok) {
      router.refresh();
    } else {
      setActionError(res.error.message);
    }
  }

  async function handleDelete(id: string, name: string) {
    if (
      !confirm(
        `Excluir "${name}" PERMANENTEMENTE?\n\nTransações existentes perderão o vínculo com esta categoria (o histórico é mantido).`,
      )
    )
      return;
    setActionError(null);
    const res = await callAction(() => deleteCategory({ id }));
    if (res.ok) {
      router.refresh();
    } else {
      setActionError(res.error.message);
    }
  }

  return (
    <div className="space-y-6">
      {/* Global action error */}
      {actionError && (
        <div role="alert" aria-live="assertive" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{actionError}</div>
      )}

      {/* Create button / inline form */}
      {!showCreate ? (
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="w-full rounded-xl border-2 border-dashed border-border py-3 text-sm font-medium text-muted-foreground hover:border-blue-400 hover:text-blue-600"
        >
          + Nova categoria
        </button>
      ) : (
        <CreateForm
          expenseTree={expenseTree}
          incomeTree={incomeTree}
          onDone={() => setShowCreate(false)}
        />
      )}

      {/* Despesas */}
      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Despesas
        </h2>
        {expenseTree.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma categoria de despesa.</p>
        ) : (
          <ul className="rounded-xl border border-border bg-card divide-y divide-border overflow-hidden">
            {expenseTree.map((node) => (
              <CategoryRow
                key={node.id}
                node={node}
                depth={0}
                type="EXPENSE"
                onEdit={handleEdit}
                onArchive={handleArchive}
                onDelete={handleDelete}
              />
            ))}
          </ul>
        )}
      </section>

      {/* Receitas */}
      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Receitas
        </h2>
        {incomeTree.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma categoria de receita.</p>
        ) : (
          <ul className="rounded-xl border border-border bg-card divide-y divide-border overflow-hidden">
            {incomeTree.map((node) => (
              <CategoryRow
                key={node.id}
                node={node}
                depth={0}
                type="INCOME"
                onEdit={handleEdit}
                onArchive={handleArchive}
                onDelete={handleDelete}
              />
            ))}
          </ul>
        )}
      </section>

      {/* Edit sheet */}
      {editState && (
        <EditSheet
          editState={editState}
          sameTypeTree={editState.type === "EXPENSE" ? expenseTree : incomeTree}
          onDone={() => setEditState(null)}
        />
      )}
    </div>
  );
}
