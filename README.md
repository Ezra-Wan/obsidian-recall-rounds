# Rondino

Practice quizzes and review written answers in your Obsidian notes.

[简体中文](README.zh-CN.md) · [Install or update](#install-or-update) · [Changelog](CHANGELOG.md)

| Version | Features |
| --- | --- |
| [Recall Rounds 3.4.0 · Stable](https://github.com/Ezra-Wan/obsidian-rondino/releases/tag/3.4.0) | Written review on desktop. Group notes, check off three passes and revisit starred questions. |
| [Rondino · Development](https://github.com/Ezra-Wan/obsidian-rondino/blob/develop/README.md) | Adds multiple-choice quizzes, mistake review and 15 built-in skins. One plugin for both question types. |

This page covers **Recall Rounds 3.4.0** for Obsidian desktop 1.7.2 or later. To bring your Quiz Rounds progress into Rondino, [follow the upgrade guide](https://github.com/Ezra-Wan/obsidian-rondino/blob/develop/README.md#install-or-update) before removing the old plugin.

## Install or update

Download the matching ZIP from [Releases](https://github.com/Ezra-Wan/obsidian-rondino/releases/tag/3.4.0). Extract it and put the `xigai-mirror` folder in your vault’s `.obsidian/plugins/` directory. Reload Obsidian and enable Recall Rounds under **Settings → Community plugins**.

To update an existing installation, disable the plugin and back up its folder. Replace only `main.js`, `manifest.json`, `styles.css` and `SKILL.md`. **Keep `data.json`** for your groups, favorites and review history.

## Start with your notes

Search for `Learn` in the command palette or click the round R in the left ribbon. **Checkmarks appear only in notes you add to a review group.** Hiding Learn hides the checkmarks and preserves your progress.

| Material | How to add it |
| --- | --- |
| Notes in this vault | Open a note and press `Alt + G` to choose a group. Use the pencil beside a group to select several notes. Run **Check questions in current note** to see what the plugin recognizes. |
| Markdown outside this vault | Choose **Import questions** in Learn. Select a file or paste Markdown, check the questions and answers, then import and add the note to a group. |
| PDFs, scans or photos | Copy the AI import prompt from Learn. Send the prompt and original material to an AI of your choice. Verify the question count and answers against the original before importing the Markdown. |

New vaults recognize level-three headings and lines starting with `Q:` or `Q：` as questions. Write the answer below the question. **Question matching** lets you choose different heading levels or prefixes. Changes apply across this vault. You can keep or restore the rules in Learn. Recall skips content inside paired `quiz` markers.

## Review

| Action | How it works |
| --- | --- |
| Record a pass | In Reading view or Live Preview, click one of the three boxes beside a question. Click the last checked box to undo one pass. |
| Check progress | The count shows how many questions you have reviewed at least once. The bar shows all three passes. Click the count for a breakdown by note. |
| Review at random | Click the shuffle icon to open a question in the original note. Unseen questions come first. Questions with one check then appear more often than those with two. |
| Focus on favorites | Star a question and move the switch to the star. Shuffle draws from the group’s favorites, including questions with all three checks. |
| Write a note or edit an answer | In Reading view, click the note icon or right-click an answer and choose **Edit answer**. Saving writes to the Markdown file. |

Click **+** to group notes across folders. Double-click a group name to rename it. Right-click to edit or delete the group. A note can belong to multiple groups and shares its checks across them.

Under **Learn → Appearance**, turn on **Minimal mode** to place a short progress bar below the count. Hover over the switch row to reveal **+**. Right-click or long-press a group name to edit it.

## Edits and recovery

- Numbers are part of the question title. Editing an answer preserves its checks. Inserting a question leaves other titles intact. After a section rename, you can confirm whether to keep checks when the questions still match.
- If a note moves, use the missing entry in its group to reconnect it. Deleting a group keeps progress by default. You can choose to erase checks for notes used only by that group.
- **Sync reviews for matching titles** is off by default. Turning it on gives questions with identical titles across all review groups in this vault the **lowest existing count**, even if the answers differ. Until you confirm, you can restore the original counts. This also undoes any new checks on the affected questions.

<details>
<summary>Install from source and check an import</summary>

Copy the four installation files directly from the repository root. No build step is required. Run `node --test --test-isolation=none tests/*.test.cjs` with Node.js 24 to run the tests.

Run `node main.js --check "questions.md" --summary` for a read-only count. [SKILL.md](SKILL.md) contains instructions for local AI tools.

</details>

[MIT license](LICENSE)
