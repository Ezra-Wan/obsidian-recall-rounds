# Recall Rounds · 背大题

Practice long answers in your Obsidian notes. Fold the answer, recall it, then check your work against the original. Star questions you want to revisit and draw from those favorites before an exam.

[简体中文 · Obsidian 背题](README.zh-CN.md) · [Install or update](#install-or-update) · [Changelog](CHANGELOG.md) · [Quiz Rounds](https://github.com/Ezra-Wan/obsidian-quiz-rounds)

**This page covers the unreleased 3.4.0 build.** For the [3.3.0 desktop download](https://github.com/Ezra-Wan/obsidian-recall-rounds/releases/download/3.3.0/obsidian-question-review-3.3.0.zip), see the [3.3.0 documentation](https://github.com/Ezra-Wan/obsidian-recall-rounds/tree/3.3.0).

![Two questions in Reading view. The first has one checkmark and the second is a favorite.](images/recall-note-en.png)

## Start with one note

**Checkmarks appear only in notes you add to a review group.** Open the Space example from the command palette and press `Alt+G` to choose a group. You can also paste these questions into a new note, then press `Alt+G`.

```markdown
### Why do we see the same side of the Moon from Earth?

The Moon takes as long to turn once on its axis as it does to orbit Earth.

### Does the far side ever get sunlight?

Yes. At new moon, the far side faces the Sun.
```

In Reading view or Live Preview, fold the first answer using the arrow beside the heading. Try to recall it, then expand it and click the first box. If the group holds only these two questions, the count goes from **0/2** to **1/2**. The second check on the same question leaves the count at **1/2**. It counts questions you’ve reviewed at least once. Click the rightmost checkmark to undo one review.

## Learn

Search for `Learn` in the command palette or click the round R in the left ribbon. The panel opens below the file explorer. Drag the tab to move it. Hiding the panel also hides the checks and keeps your progress. The panel is called **Recall**. Enable Quiz Rounds alongside it to share one **Quiz & Recall** panel and settings page.

| Task | Action |
| --- | --- |
| Create a group | Click the plus beside the mode switch. Select whole folders or individual notes across folders. |
| Use fewer controls | Turn on **Learn → Appearance → Minimal mode**. The bar sits below the count. Hover over the switch row for **+**. Right-click or long-press the group name to edit the group. |
| Rename a group | Double-click the name or right-click the row and choose **Rename**. Type in place. Press Enter or click away to save. Esc cancels. |
| Change membership | Click the pencil or right-click and choose **Edit group**. You can edit empty groups. Add new notes, imports and copies explicitly. |
| Check progress | Click the count to see the notes in the group. Hover over the bar to check the totals for each pass. |
| Review favorites | Star a question and switch from the book to the star in Learn. Each group shows its favorite count. Shuffle draws only favorites, including those with three checks. |
| Delete a group | Right-click and choose **Delete group**. Reviews are kept by default. Notes stay in place. |

The same note can belong to several groups and shares its checks across them. Removing it from the last group hides the checks and editing controls. Adding it again restores the controls and saved reviews.

## Import your own material

| Material | How to use it |
| --- | --- |
| A note in this vault | Press `Alt+G` to choose a group. Run **Check questions in current note** from the command palette to see what matches. |
| Markdown outside the vault | In Learn, choose **Import questions**. Select a file or paste the text, review the preview, then choose **Import** and **Add to group**. If the name is taken, Learn saves the note under a new name. |
| A PDF, scan or photo | Choose **Copy AI import prompt**. Send it with the source to an assistant of your choice, then import the Markdown it returns. |

The plugin copies the prompt to the clipboard. Check the questions and answers against the original, especially outlines and passages that span multiple pages.

<details>
<summary>Use a local assistant to prepare and check a question bank</summary>

> Use the plugin’s SKILL.md to turn my attachments into a new question bank. Keep the originals. Check each question and answer with the plugin, compare them to the source, and report counts and unresolved items by file.

You can also attach [SKILL.md](SKILL.md). With custom matching rules, use the prompt copied from Learn. A single prompt covers both plugins when enabled together.

Choose **Copy check results** to share one note’s questions, answers and flagged lines. An assistant with permission to run Node.js can read a file from the plugin directory with `node main.js --check "questions.md"`. Use `--summary` for counts, `--line 21` for a source line or `--find "keyword"` to filter results.

</details>

### Mixing review prompts and multiple-choice questions

This development branch skips content enclosed by standalone `<!-- quiz -->` and `<!-- /quiz -->` lines. A note may contain several pairs. Separate choices into questions with `---` and keep the regions unnested. Headings in a quiz do not change the surrounding review section. The regions stay out of checkmarks, counts and random review even when the choice plugin is absent.

## Pick the next question

Say you have ten minutes and know you keep starting at the top of the same chapter. In **Learn**, click **Random review** beside a group. You’ll land on a question in one of its notes. You can leave a tricky one unchecked and come back to it later.

- **One group** — click **Random review** in its row in **Learn**. **All groups** — run **Jump to a random question** from the command palette. A note in two groups gets counted once in the combined draw.
- **First pass** — as long as any questions have no checks, the draw stays with those questions.
- **Later rounds** — a question with one check gets twice the weight of a question with two. If another question is available in the chosen round, you won’t get the same one twice in a row.
- The regular draw skips questions with three checks, excluded questions and unresolved duplicates. Jumping never adds a checkmark.

For a one-handed shortcut, open **Review settings → Customize hotkeys**, select **Jump to a random question**, then **Configure**. Obsidian manages the binding. The new command leaves the choice of keys to you.

## Use the notes you already have

**Write a short question.** Start a paragraph line with `Q:` and put the answer below it. If you want to fold an answer, use a heading instead. The fold arrow is Obsidian’s own heading control.

```markdown
Q: Which planet has the shortest year?
Mercury.
```

**Match your own format.** In **Question matching**, choose heading levels or add a prefix such as `Question:`. Prefixes are literal and case-sensitive. To show `Q:` at the start of a line without creating a question, type `Q\:` or wrap the prefix in backticks.

**Check a rule change in context.** The preview counts questions across the vault. After saving, look at your notes and use the notice in Learn to keep or restore the rules. It stays available after a restart. Restoring the old rules leaves your other settings and subsequent reviews in place.

**Choose what counts.** Right-click a question to skip it, an H2 to skip a section, or a file to manage the entire note. A whole-note choice takes priority over sections, and a section choice takes priority over individual questions. Switch back to individual settings to bring back your earlier choices.

The three colors in a progress bar show how many questions have at least one, two or three checks. You can change the size, shape and colors of the checkboxes under **Appearance**.

## Install or update

Requires **Obsidian desktop 1.7.2 or later**. Recall Rounds works on its own. Its folder is `.obsidian/plugins/xigai-mirror/` in your vault.

- **Development build 3.4.0** — Copy `main.js`, `manifest.json`, `styles.css` and `SKILL.md` from this branch into the plugin folder. No build step is required.
- **Stable 3.3.0** — Extract the [3.3.0 ZIP](https://github.com/Ezra-Wan/obsidian-recall-rounds/releases/download/3.3.0/obsidian-question-review-3.3.0.zip) and place the `xigai-mirror` folder under `.obsidian/plugins/`. This version predates the shared Learn panel, editing in Reading view and favorites.

Reload Obsidian and enable Recall Rounds under **Settings → Community plugins**. The interface follows Obsidian’s language by default.

**Upgrading from 逐题背诵 or an older version** — Disable the plugin, back up its folder, and replace only the installation files. **Keep `data.json`.** Older vaults may still match just H3 and `Q：`. Add `Q:` under Question matching if you want both forms.

## What happens to my progress?

Checks live in `.obsidian/plugins/xigai-mirror/data.json`. Checking a box leaves the Markdown untouched. The plugin looks for eligible notes locally. Only grouped notes participate in review counts, random draws, and title sync. It doesn’t send your notes to a server. It reads your Obsidian hotkey settings to display assigned keys.

- **Edit in reading view.** The note icon opens a margin note saved to the Markdown file as a foldable callout. Hover over an answer or use its context menu to edit it. Right-click between questions to insert one, or hover at the bottom left to append a new question. The plugin checks the title and neighboring questions, then patches the edited text. If the same paragraph has changed or the question cannot be located safely, copy your draft before reopening the editor.
- **Titles and reviews.** Numbers are part of a title. Inserting a question leaves other titles alone. Changing an answer preserves reviews. A renamed section may offer to keep checks when the prompts, order and hierarchy still match. You can restore individual checks manually.
- **Disable matching.** Toggle any heading level or turn off heading or prefix matching. The Learn banner lets you keep or restore the rules. Inactive formats retain their notes and review history.
- **Missing notes.** Open the missing file in the group and select an ungrouped note with a matching outline to restore its memberships and reviews.
- **Matching titles.** Reviews are independent by default. Ambiguous duplicates within one section pause until they can be distinguished. With **Sync reviews for matching titles** on, matching titles in all active review groups in the current vault share the lowest count, including zero. Answers may differ. Hover or click the information icon for the number affected.
- **Restore reviews.** When you turn on sync, Learn offers a choice that remains available across restarts. **Restore reviews** turns off sync and restores the previous counts for the affected questions, including undoing any new checks on those questions. Other questions keep their progress. **Keep sync** discards this backup. Turning sync off after that leaves the current counts in place.
- **Deleting a group** keeps progress by default. You can also erase the checks for notes used only by that group. Notes shared with other groups keep their checks. The notes themselves and skip preferences are preserved.

If something goes wrong, [open an issue](https://github.com/Ezra-Wan/obsidian-recall-rounds/issues) with a short invented example, your Obsidian version, and what you expected to happen. Please keep your vault and `data.json` private. They can contain paths, headings, and question text.

## Development

`main.js` is the source Obsidian loads. There’s no build step. Obsidian supplies the CodeMirror modules used in Live Preview at runtime. Run `node --test --test-isolation=none tests/*.test.cjs` with Node.js 22.15+ or 24 to run all tests without opening a vault.

[Changelog](CHANGELOG.md) · [MIT license](LICENSE)
