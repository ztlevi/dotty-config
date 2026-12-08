string_join() {
  local IFS="$1"
  shift
  echo "$*"
}

color-palette() {
  for i in {0..255} ; do
    printf "\x1b[48;5;%sm%3d\e[0m " "$i" "$i"
    if (( i == 15 )) || (( i > 15 )) && (( (i-15) % 6 == 0 )); then
      printf "\n";
    fi
  done
}

b64() {
  image=$(openssl base64 -in $1 | tr -d "\n")
  echo "![img](data:image/png;base64,$image)" | pbcopy
}

function unixtime-convert {
  # Usage: unixtime-convert 1638858888.708148250 UTC
  local TimeZone=${2:-"America/Los_Angeles"}
  TZ=$TimeZone date -d @"$1" +'%Y-%m-%d %H:%M:%S %Nns'
}

center_text() {
  # Function "center_text": center the text with a surrounding border

  # first argument: text to center
  # second argument: glyph which forms the border
  # third argument: width of the padding

  local terminal_width=$(tput cols) # query the Terminfo database: number of columns
  local text="${1:?}"               # text to center
  local glyph="${2:-=}"             # glyph to compose the border
  local padding="${3:-2}"           # spacing around the text

  local text_width=${#text}

  local border_width=$(((terminal_width - (padding * 2) - text_width) / 2))

  local border= # shape of the border

  # create the border (left side or right side)
  for ((i = 0; i < border_width; i++)); do
    border+="${glyph}"
  done

  # a side of the border may be longer (e.g. the right border)
  if (((terminal_width - (padding * 2) - text_width) % 2 == 0)); then
    # the left and right borders have the same width
    local left_border=$border
    local right_border=$left_border
  else
    # the right border has one more character than the left border
    # the text is aligned leftmost
    local left_border=$border
    local right_border="${border}${glyph}"
  fi

  # space between the text and borders
  local spacing=

  for ((i = 0; i < $padding; i++)); do
    spacing+=" "
  done

  # displays the text in the center of the screen, surrounded by borders.
  printf "${left_border}${spacing}${text}${spacing}${right_border}\n"
}

sshf() {
  # Forward ssh port
  if [ "$#" -ne 2 ]; then
    echo "usage: sshf 10.0.0.1 6006"
    return 1
  fi
  local host="${1}"
  local port="${2}"
  local process_id="$(lsof -ti:${port})"
  [[ -n $process_id ]] && kill -9 $process_id
  ssh -NfL ${port}:localhost:${port} ${host}
}

# fuzzy find projects
ff_projects() {
  # Each root is consist of PATH:scan_depth
  project_scans=("${HOME}:1" "${HOME}/Dropbox:1" "${HOME}/go/src:1" "${XDG_CONFIG_HOME}:1"
                 "${HOME}/dev:3" "${HOME}/dev-local:2" "${HOME}/git:2")

  projects=()
  local project scan_depth
  for project_scan in ${project_scans[@]}; do
    IFS=: read -r project scan_depth <<<"${project_scan}"
    project="$(readlink $project || echo $project)"
    if [[ -d ${project} ]]; then
      # Suppress errors, some dirs, e.g. .Trash, sometimes are not readable
      {
        if _is_callable fd; then
          dirs=($(fd --max-depth ${scan_depth} -t d . ${project}))
        else
          dirs=($(find ${project} -maxdepth ${scan_depth} -type d))
        fi
        for dir in ${dirs[@]}; do
          if [[ -d ${dir}/.git ]]; then
            projects+=(${dir})
          fi
        done
      } 2>/dev/null
    fi
  done

  local IFS=$'\n'
  if _is_callable sk; then ff_cmd="sk"
  elif _is_callable fzf; then ff_cmd="fzf"
  else
    echo-fail "Please fzf or skim (sk) first"
    return 1
  fi
  selected_project=$(echo "${projects[*]}" | $ff_cmd)

  if [[ -n "$selected_project" ]]; then
    cd ${selected_project}
  fi
}
alias pp=ff_projects

# fkill - fuzzy find kill processes
fkill() {
  if _is_callable sk; then ff_cmd="sk"
  elif _is_callable fzf; then ff_cmd="fzf"
  else
    echo-fail "Please fzf or skim (sk) first"
    return 1
  fi
  pids=($(procs $(whoami) | sed '1,2d' | $ff_cmd -m | awk '{print $1}'))
  echo-info "kill -9 ${pids[@]}"
  kill -9 ${pids[@]} || "Failed to kill ${pids[@]}"
}

# fman - fuzzy find man page
fman() {
  if _is_callable sk; then ff_cmd="sk"
  elif _is_callable fzf; then ff_cmd="fzf"
  else
    echo-fail "Please fzf or skim (sk) first"
    return 1
  fi
  man -k . | $ff_cmd -q "$1" --prompt='man> ' | awk -F'\(' '{print $1}' | xargs -r man
}

# Update dotty. Topic-specific work lives in each topic's `_init` as a `sync()` hook (run via
# `deploy -s`, enabled topics only), e.g. editor/emacs pulls doom config, shell/zsh clears caches.
update_dotty() {
  rm -f ${DOTTY_UPDATE_LOG} && touch ${DOTTY_UPDATE_LOG}

  echo-info "Pulling dotty repos"
  (cd $DOTTY_CONFIG_HOME && git checkout -q main && git-safe-pull) &
  (cd $DOTTY_HOME && git-safe-pull) &
  [[ -d $DOTTY_ASSETS_HOME ]] && (cd $DOTTY_ASSETS_HOME && git-safe-pull) &
  wait

  # Relink all enabled topics in the background; keep output so failures are visible
  local relink_log=$(mktemp -t dotty-relink.XXXXXX)
  $DOTTY_HOME/deploy -l -a &>$relink_log &
  # Run each enabled topic's sync() hook
  $DOTTY_HOME/deploy -s -a
  wait

  # `--clean` removes everything not loaded in *this* shell, so it can't run inside deploy
  topic-enabled-p shell/zsh && zinit delete --clean -y

  if rg -q 'FAIL' $relink_log; then
    echo-fail "Relinking topics had failures:"
    rg 'FAIL' $relink_log
  else
    echo-ok "Relinked all enabled topics"
  fi
  command rm -f $relink_log

  $DOTTY_HOME/legacy_sync_script.zsh

  if [[ -s ${DOTTY_UPDATE_LOG} ]]; then
    echo-info "Dotty update log"
    cat ${DOTTY_UPDATE_LOG}
  fi
  rm -f ${DOTTY_UPDATE_LOG}
}
alias uu='update_dotty'
uuh() {
  git -C $XDG_CONFIG_HOME/dotty reset --hard HEAD
  git -C $XDG_CONFIG_HOME/dotty/config reset --hard HEAD
  update_dotty
}

# Delete a path on both sides of a mutagen sync session.
# Needed because mutagen refuses to propagate a delete when the target
# directory contains content it doesn't track (e.g. ignored .git dirs),
# leaving the whole subtree stuck on the other side.
# Usage: mutagen-rm [-f] <path-relative-to-sync-root> [session=dev]
mutagen-rm() {
  emulate -L zsh
  local force=0
  [[ "$1" == "-f" ]] && { force=1; shift }

  if [[ -z "$1" ]]; then
    echo-fail "usage: mutagen-rm [-f] <relative-path> [session=dev]"
    return 1
  fi
  local rel_path="$1"
  local session="${2:-dev}"
  rel_path="${rel_path#/}"
  if [[ -z "$rel_path" || "$rel_path" == "." ]]; then
    echo-fail "Refusing to delete the sync root itself"
    return 1
  fi

  local info alpha_path beta_user beta_host beta_path
  info=$(mutagen sync list "$session" --template '{{with index . 0}}{{.Alpha.Path}}|{{.Beta.User}}|{{.Beta.Host}}|{{.Beta.Path}}{{end}}' 2>/dev/null)
  if [[ -z "$info" ]]; then
    echo-fail "Could not find mutagen session '${session}'"
    return 1
  fi
  IFS='|' read -r alpha_path beta_user beta_host beta_path <<<"$info"

  local local_target="${alpha_path}/${rel_path}"
  local remote_target="${beta_path}/${rel_path}"

  if (( ! force )); then
    echo-info "About to rm -rf on both sides of session '${session}':"
    echo "  local:  ${local_target}"
    echo "  remote: ${beta_user}@${beta_host}:${remote_target}"
    read -q "REPLY?Proceed? [y/N] "
    echo
    [[ "$REPLY" == "y" ]] || { echo-fail "Aborted"; return 1 }
  fi

  echo-info "Deleting locally: ${local_target}"
  rm -rf "${local_target}"

  echo-info "Deleting on remote: ${beta_user}@${beta_host}:${remote_target}"
  ssh "${beta_user}@${beta_host}" "rm -rf ${(qq)remote_target}"

  echo-info "Flushing mutagen session '${session}'"
  mutagen sync flush "${session}"

  echo-ok "Deleted '${rel_path}' on both sides of '${session}'"
}
