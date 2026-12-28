# Recall Rounds · 背大题

Obsidian 背题 · Practice long answers in your Obsidian notes. Draw a question, say the answer from memory, then check it against your notes.

[简体中文 · 背大题](README.zh-CN.md) · [Download for desktop](https://github.com/Ezra-Wan/obsidian-recall-rounds/releases/download/3.3.0/obsidian-question-review-3.3.0.zip) · [Release notes](https://github.com/Ezra-Wan/obsidian-recall-rounds/releases/tag/3.3.0)

## Import your own material

In the development build, search for `Learn` in the command palette and choose **Import questions**. Pick a Markdown file or paste text, check the preview, then choose **Import** to create a new note. Existing files keep their names and contents. Use **Check current note** for a note that is already in the vault.

**Checks appear only on notes in a review group.** Choose **Add to group** after importing or press `Alt+G` in an existing note. Removing a note from its last group hides the checks and editing controls. Its reviews are available again if you add the note back.

For a PDF or a scan, choose **Copy AI import prompt**. Send the text and the source to an assistant of your choice, then import its Markdown. The plugin only copies the prompt. Check the returned questions and answers against the source. The preview cannot detect omissions or verify the answers.

For an assistant with local file access, you can also say this.

> Use the plugin’s SKILL.md to turn my attachments into a new question bank. Keep the originals. Check each question and its answer with the plugin, compare them to the source, and report counts and unresolved items by file.

If your assistant cannot read the plugin folder, attach [SKILL.md](SKILL.md). Prefer the copied prompt for custom matching rules. With both plugins enabled, one prompt covers both.

Use **Copy check results** in the note check or import preview to share this note’s questions, answers and flagged lines. An assistant with permission to run Node.js can also read one file from the plugin directory with `node main.js --check "questions.md"`. Add `--summary` for counts and issues, `--line 21` for a source line or `--find "keyword"` to filter the results.

![Open Learn, draw a question, reveal the answer, then check the first box.](images/recall-steps-en.png)

The guide and shared Learn panel are in this development branch. The 3.3.0 download predates both. For the new features, install `main.js`, `manifest.json` and `styles.css` from this branch. Place `SKILL.md` in the same folder for local assistants.

## Start with one note

With the [development build](#install-or-update), open the Space example from the command palette. Press `Alt+G` to add the note to a group. Three of its five questions match the default rules.

You can also paste the following into a note and press `Alt+G` to choose a group.

```markdown
### Why do we see the same side of the Moon from Earth?

The Moon takes as long to turn once on its axis as it does to orbit Earth.

### Does the far side ever get sunlight?

Yes. At new moon, the far side faces the Sun.
```

In **Reading view** or **Live Preview**, fold the first heading with the arrow next to it. Try to answer before you expand it. If these are the only two questions in your group, clicking the first box changes its progress from **0/2 to 1/2**. When you revisit the same question, click the next box. The count stays at **1/2** because you’ve still covered just one of the two questions. Click the rightmost checkmark to undo one review.

**Want to read without the review controls?** Click the round R icon on the left to hide or restore the window and the checkboxes. You can also run **Toggle study panel**. Learn opens in the lower half of the left sidebar. Use the move button or drag the tab to reposition it. Random review opens notes in the main document area. If the companion quiz plugin is installed, both plugins share the window and settings tab. Each keeps its own history.

**Choose what to study.** Use the plus beside the review switch in Learn to create a group, or the pencil to edit one. Check a folder to select the notes currently in it, then clear individual boxes to narrow the selection. A group can span folders. Add new notes, imports and copies manually. Existing memberships survive the update.

Search **Learn** in the command palette. The panel is called **Recall** or **Quiz & Recall** when [Quiz Rounds](https://github.com/Ezra-Wan/obsidian-quiz-rounds) is enabled. Every group has its own row. Use the pencil to edit it, or right-click the row to rename, edit or delete the group. Hover over the bar to see the progress for each pass. Progress stays in `xigai-mirror`.

Click the star beside a question to add or remove a favorite. Select the star on the review switch in Learn to see the count for each group. The green bars stay full. Shuffle now draws from that group’s favorites, including questions with three checks.

### Mixing review prompts and multiple-choice questions

This development branch skips content enclosed by standalone `<!-- quiz -->` and `<!-- /quiz -->` lines. A note may contain several pairs. Separate choices into questions with `---` and keep the regions unnested. Headings in a quiz do not change the surrounding review section. The regions stay out of checkmarks, counts and random review even when the choice plugin is absent.

## Pick the next question

Say you have ten minutes and know you keep starting at the top of the same chapter. In **Learn**, click **Random review** beside a group. You’ll land on a question in one of its notes. You can leave a tricky one unchecked and come back to it later.

- **One group** — click **Random review** in its row in **Learn**. **All groups** — run **Jump to a random question** from the command palette. A note in two groups gets counted once in the combined draw.
- **First pass** — as long as any questions have no checks, the draw stays with those questions.
- **Later rounds** — a question with one check gets twice the weight of a question with two. If another question is available in the chosen round, you won’t get the same one twice in a row.
- Questions with three checks, skipped questions, and unresolved duplicates stay out of the draw. Jumping never adds a checkmark.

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

**Review the same note in two groups.** Select the note in each group’s editor or press `Alt+G`. The same question shares its checks across groups. Click the count beside a group to see its notes and the progress for each pass. The three colors in each progress bar show how many questions have at least one, two, or three checks. You can change the size, shape, and colors under **Appearance**.

## Install or update

Requires **Obsidian desktop 1.7.2 or later**.

1. Download the [3.3.0 ZIP](https://github.com/Ezra-Wan/obsidian-recall-rounds/releases/download/3.3.0/obsidian-question-review-3.3.0.zip). Extract it and put the `xigai-mirror` folder in `.obsidian/plugins/` inside your vault.
2. Check that `main.js`, `manifest.json`, and `styles.css` are directly inside `.obsidian/plugins/xigai-mirror/`.
3. Reload Obsidian and enable **Recall Rounds · 背大题** under **Settings → Community plugins**. The interface follows Obsidian’s language by default. English and Simplified Chinese are available.

**Upgrading from 逐题背诵?** The name changed, but the plugin ID and folder are the same. Disable the plugin, back up its folder, and replace only the three files above. **Keep `data.json`.** Re-enable Recall Rounds. Older vaults with review records may still use just H3 and `Q：`. Add `Q:` in Question matching if you want both forms.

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

`main.js` is the source Obsidian loads. There’s no build step. Obsidian supplies the CodeMirror modules used in Live Preview at runtime. Run `node --test tests/random-review.test.cjs` with Node.js 22.15+ or 24 to exercise the draw and navigation logic without a vault.

[Change history](CHANGELOG.md) · [MIT license](LICENSE)
