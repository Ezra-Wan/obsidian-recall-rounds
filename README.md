# Recall Rounds

Practice multiple choice and review written answers in the same Obsidian vault. Open quizzes in a dialog, check off review passes beside each question, and organize the two sets of notes independently in Learn.

**4.0.0-dev.1 · Development build** · Obsidian 1.7.2+ · [简体中文](README.zh-CN.md) · [Install or update](#install-or-update) · [Changelog](CHANGELOG.md)

> This branch includes Quiz Rounds. The combined build has not been released. [Recall Rounds 3.4.0](https://github.com/Ezra-Wan/obsidian-recall-rounds/releases) supports written review only.

## Install or update

Install **Recall Rounds** once. Copy `main.js`, `manifest.json`, `styles.css` and `SKILL.md` from this branch into `.obsidian/plugins/xigai-mirror/` in your vault. If you built a ZIP, extract the `xigai-mirror` folder into `.obsidian/plugins/`. Reload Obsidian and enable Recall Rounds under **Settings → Community plugins**.

**Upgrading from either plugin**

1. Let progress finish saving, disable the old plugins and back up their folders. **Keep the old `yiji-practice` directory.** Uninstalling it before the transfer can remove the records you want to keep.
2. Replace only the four installation files in `xigai-mirror`. Keep `data.json` and all subfolders.
3. Enable the combined version only. The first time the quiz feature loads, it copies the available groups, scope, index and progress files from `yiji-practice` in this vault into `xigai-mirror/quiz/`. It leaves the originals intact. Subsequent starts use the new directory.
4. Check your groups, saved answers, mistakes and review marks in Learn. If the old Quiz plugin is still enabled, disable it and reload Recall Rounds. If a transfer fails, written review stays available. Check the source files and storage permissions before retrying.

## Start with your notes

Search for `Learn` in the command palette or click the round R in the left ribbon. Use the pencil beside a group to select notes. The same note can belong to multiple groups of either type.

| Material | How to add it |
| --- | --- |
| Notes in this vault | Run **Check questions in current note**. Quizzes default to files in the top-level `题库/` folder and names ending in `.题库.md`. Add other files or folders from their context menu. For written review, press `Alt + G` to choose a group. |
| Markdown outside this vault | Choose **Import questions** in Learn. Select a file or paste Markdown, check the questions and answers, then import and add the note to a group. |
| PDFs, scans or photos | Copy the AI import prompt in Learn. Give the prompt and original material to an AI of your choice. Verify the question count and answers against the original before importing. |

Click **+** to create a group. Double-click its name to rename it. Right-click or long-press to edit or delete a group. Minimal mode in **Appearance** uses a short progress bar on desktop and counts alone on tablets.

## Multiple choice

Click the play icon beside a group. The order menu switches between sequential, random and mixed practice. The adjacent mistake book limits the question pool independently. Each combination remembers its place. The group draws exact duplicates once and lets you resolve conflicting keys by source.

- Click an option or use the keyboard. A second press deselects an item in a multiple-answer question. You can change the selection while holding Space. Release to submit, then press again to advance.
- The keyboard icon offers `1234`, `QWER` and `ASDF`. The fifth key (`5`, `T` or `G`) picks option five when present and “I don’t know” otherwise. Use the pointer from option six onward.
- Use the arrows to browse. Space returns to the current question with its draft intact.
- Switch Learn to mistakes to see the remaining count and the fraction of the group in the book. Click the count for a breakdown. Repeated correct answers retire a mistake. Mixed practice can bring it back later.

Write choices on separate lines starting at `A.`, followed by an answer such as `答案：AC` and an optional `解析：` explanation. Questions and options can include math and local images. Use a standalone `---` between questions. Put literal divider lines in fenced code.

In mixed notes, surround the quiz section with `<!-- quiz -->` and `<!-- /quiz -->`, each on its own line. Quiz detection then uses only paired sections, which written review skips. Without markers it scans the entire note.

## Written review

Start a question with a level-three heading, `Q:` or `Q：`, followed by its answer below. Adjust heading levels and prefixes in **Question matching**. Only notes assigned to review groups show checkboxes. Hiding Learn hides the controls and keeps your progress.

| Action | How it works |
| --- | --- |
| Record a pass | In Reading view or Live Preview, click one of the three boxes. Click the last checked box to undo one pass. |
| Check progress | The count shows questions reviewed at least once. The desktop bar includes all three passes. The tablet ring shows first-pass progress. Click the count for a breakdown by note. |
| Review at random | Shuffle opens a question in its original note. Unseen questions come first, then questions with fewer checks. |
| Focus on favorites | Star a question and switch to favorites. Shuffle draws from the group’s starred questions, including ones with all three checks. |
| Write a note or edit an answer | In Reading view, click the note icon or right-click an answer and choose **Edit answer**. On a tablet use **…**. Saving writes to the original Markdown. |

Numbers are part of question titles. Editing answers preserves checks. Inserting a question leaves later titles intact. After a section rename, you can confirm whether to keep matching checks. Use a missing entry in its group to reconnect a moved file.

**Sync reviews for matching titles** is off by default. Enabling it gives identical titles across this vault’s review groups the lowest existing count, even if answers differ. Restoring the previous counts before confirmation also undoes new checks on those questions.

## Skins

Use the palette in Learn or the quiz window, or open **Appearance → Skins**. Choose from 15 built-in skins or select **Default** at the top to restore the original appearance. Expanding a group lets you browse. Select a style to apply it.

**Import skins** accepts one JSON or ZIP file with one or more groups. Importing preserves your current selection. Recall copies the styles and referenced images into this vault, so you can move the original file afterwards. Removing the active group restores **Default**.

## Storage and compatibility

Back up notes and attachments along with `xigai-mirror/data.json` and the entire `xigai-mirror/quiz/` directory. Include `xigai-mirror/skins/` to preserve the selection and imported skins. Tablet controls support swipes and long presses. Testing the combined plugin on a physical iPad is still pending.

[Development and local checks](DEVELOPMENT.md) · [AI import rules](SKILL.md) · [MIT license](LICENSE)
