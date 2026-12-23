class Solution {
    public ListNode dropStep(ListNode head, int k) {
        ListNode start = new ListNode(0, head);
        ListNode ahead = start;
        for (int i = 0; i < k; i++) ahead = ahead.next;
        ListNode behind = start;
        while (ahead.next != null) {
            ahead = ahead.next;
            behind = behind.next;
        }
        behind.next = behind.next.next;
        return start.next;
    }
}
