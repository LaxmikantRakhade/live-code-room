// Usage: sandbox <command> [arguments]
// Starts a command with a system call filter that it, and everything it starts, can never remove.
// Blocked: network sockets, looking into other processes, new namespaces and other kernel features
// that a normal program does not need. Linux on x86-64 and ARM64.

#include <errno.h>
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <stddef.h>
#include <stdio.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <sys/syscall.h>
#include <unistd.h>

#if defined(__x86_64__)
#define ARCH AUDIT_ARCH_X86_64
#elif defined(__aarch64__)
#define ARCH AUDIT_ARCH_AARCH64
#else
#error "unsupported processor"
#endif

#define NEW_NAMESPACES 0x7E020000 // all CLONE_NEW* flags that clone() accepts

#define LOAD(field) BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, field))
#define RETURN(value) BPF_STMT(BPF_RET | BPF_K, value)
#define FAIL(error) RETURN(SECCOMP_RET_ERRNO | (error))
#define DENY(name, error) BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_##name, 0, 1), FAIL(error)

int main(int argc, char **argv) {
  if (argc < 2) return 2;

  struct sock_filter filter[] = {
      LOAD(arch),
      BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, ARCH, 1, 0),
      RETURN(SECCOMP_RET_KILL_PROCESS),
      LOAD(nr),
      BPF_JUMP(BPF_JMP | BPF_JGE | BPF_K, 0x40000000, 0, 1), // the x32 calls would go around this list
      FAIL(ENOSYS),

      DENY(ptrace, EPERM), DENY(process_vm_readv, EPERM), DENY(process_vm_writev, EPERM),
      DENY(mount, EPERM), DENY(umount2, EPERM), DENY(pivot_root, EPERM), DENY(chroot, EPERM),
      DENY(unshare, EPERM), DENY(setns, EPERM), DENY(bpf, EPERM), DENY(perf_event_open, EPERM),
      DENY(keyctl, EPERM), DENY(add_key, EPERM), DENY(request_key, EPERM), DENY(userfaultfd, EPERM),
      // "Not supported" makes programs fall back to the older calls, which can be checked.
      DENY(io_uring_setup, ENOSYS), DENY(io_uring_enter, ENOSYS), DENY(io_uring_register, ENOSYS), DENY(clone3, ENOSYS),

      BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_clone, 0, 4),
      LOAD(args[0]),
      BPF_JUMP(BPF_JMP | BPF_JSET | BPF_K, NEW_NAMESPACES, 0, 1),
      FAIL(EPERM),
      RETURN(SECCOMP_RET_ALLOW),

      BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_socket, 0, 3),
      LOAD(args[0]),
      BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, AF_UNIX, 1, 0), // only between processes on this computer
      FAIL(EACCES),
      RETURN(SECCOMP_RET_ALLOW),
  };
  struct sock_fprog program = {.len = sizeof(filter) / sizeof(filter[0]), .filter = filter};

  if (prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) || prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &program)) {
    perror("sandbox");
    return 126; // never run a program without the filter
  }
  execvp(argv[1], argv + 1);
  perror(argv[1]);
  return 127;
}
