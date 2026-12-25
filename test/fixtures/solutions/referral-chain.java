class Solution {
    public int longestChain(TreeNode root) {
        return root == null ? 0 : 1 + Math.max(longestChain(root.left), longestChain(root.right));
    }
}
