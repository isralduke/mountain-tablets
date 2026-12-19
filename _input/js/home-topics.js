const topicOptions = [...document.querySelector("#home-topic-options").content.children];
const selectedCount = Math.min(7, topicOptions.length);

for (let index = 0; index < selectedCount; index++) {
  const randomIndex = index + Math.floor(Math.random() * (topicOptions.length - index));
  [topicOptions[index], topicOptions[randomIndex]] = [topicOptions[randomIndex], topicOptions[index]];
}

const selectedTopics = topicOptions.slice(0, selectedCount).sort((a, b) =>
  a.textContent.trim().localeCompare(b.textContent.trim(), "en", { numeric: true })
);
document.querySelector("[data-selected-topics]").replaceChildren(...selectedTopics);
