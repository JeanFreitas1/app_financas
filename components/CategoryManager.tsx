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
import { SectionRule } from "@/components/SectionRule";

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
      <li className="flex items-center gap-2 border-b border-border py-[var(--row-y)] pl-2 last:border-0">
        {/* profundidade marcada por fio, não por caixa aninhada */}
        {Array.from({ length: depth }).map((_, i) => (
          <span key={i} aria-hidden="true" className="ml-2 h-5 w-px shrink-0 bg-border" />
        ))}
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
            className="text-xs text-muted-foreground underline hover:text-foreground"
          >
            editar
          </button>
          <button
            type="button"
            onClick={() => onArchive(node.id)}
            className="text-xs text-muted-foreground underline hover:text-foreground"
          >
            arquivar
          </button>
          <button
            type="button"
            onClick={() => onDelete(node.id, node.name)}
            className="text-xs text-negative underline"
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
      className="bloco space-y-3"
    >
      <h3 className="text-sm font-semibold text-foreground">Nova categoria</h3>

      {errorMsg && (
        <div role="alert" aria-live="assertive" className="rounded-sm border border-negative px-3 py-2 text-sm text-negative">{errorMsg}</div>
      )}

      {/* Type */}
      <div>
        <label htmlFor="cat-type" className="mb-1 block text-xs font-medium text-muted-foreground">Tipo</label>
        <select
          id="cat-type"
          value={type}
          onChange={(e) => {
            setType(e.target.value as TxType);
            setParentId("");
          }}
          className="field"
        >
          <option value="EXPENSE">Despesa</option>
          <option value="INCOME">Receita</option>
        </select>
      </div>

      {/* Name */}
      <div>
        <label htmlFor="cat-name" className="mb-1 block text-xs font-medium text-muted-foreground">Nome</label>
        <input
          id="cat-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex: Alimentação"
          required
          className="field"
        />
        {fieldErrors["name"] && (
          <p className="mt-1 text-xs text-negative">{fieldErrors["name"]}</p>
        )}
      </div>

      {/* Parent */}
      <div>
        <label htmlFor="cat-parent" className="mb-1 block text-xs font-medium text-muted-foreground">
          Categoria pai (opcional)
        </label>
        <select
          id="cat-parent"
          value={parentId}
          onChange={(e) => setParentId(e.target.value)}
          className="field"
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
          <label htmlFor="cat-icon" className="mb-1 block text-xs font-medium text-muted-foreground">
            Ícone (emoji, opcional)
          </label>
          <input
            id="cat-icon"
            type="text"
            value={icon}
            onChange={(e) => setIcon(e.target.value)}
            placeholder="🍔"
            maxLength={4}
            className="field"
          />
        </div>
        <div>
          <label htmlFor="cat-color" className="mb-1 block text-xs font-medium text-muted-foreground">Cor</label>
          <input
            id="cat-color"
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
          className="btn btn-primary flex-1 py-2"
        >
          {loading ? "Salvando..." : "Criar"}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="btn btn-ghost"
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
        className="fixed inset-0 z-40 bg-[var(--scrim)]"
        onClick={onDone}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Editar categoria"
        className="fixed bottom-0 left-0 right-0 z-50 rounded-t-lg border-t border-border bg-card p-6 shadow-overlay"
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
          <div role="alert" aria-live="assertive" className="mb-4 rounded-sm border border-negative px-3 py-2 text-sm text-negative">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="cat-edit-name" className="mb-1 block text-sm font-medium text-foreground">Nome</label>
            <input
              id="cat-edit-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="field"
            />
          </div>

          <div>
            <label htmlFor="cat-edit-parent" className="mb-1 block text-sm font-medium text-foreground">
              Categoria pai (opcional)
            </label>
            <select
              id="cat-edit-parent"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="field"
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
            className="btn btn-primary w-full py-3"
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
        <div role="alert" aria-live="assertive" className="rounded-sm border border-negative px-3 py-2 text-sm text-negative">{actionError}</div>
      )}

      {/* Create button / inline form */}
      {!showCreate ? (
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="w-full rounded-md border-2 border-dashed border-border py-3 text-sm font-medium text-muted-foreground hover:border-primary hover:text-primary"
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
        <SectionRule>Despesas</SectionRule>
        {expenseTree.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma categoria de despesa.</p>
        ) : (
          <ul className="rounded-md border border-border bg-card divide-y divide-border overflow-hidden">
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
        <SectionRule>Receitas</SectionRule>
        {incomeTree.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma categoria de receita.</p>
        ) : (
          <ul className="rounded-md border border-border bg-card divide-y divide-border overflow-hidden">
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
